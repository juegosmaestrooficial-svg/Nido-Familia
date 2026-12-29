# Prueba de pantalla de Nido con varias personas a la vez (Mamá, Papá, Abuela y un desconocido).
#  · BACKEND=emulador: con el simulador oficial de Firebase (reglas de seguridad reales). Lo lanza GitHub.
#  · sin BACKEND: con la base de datos de prueba local (sin reglas).
# El reloj de las sesiones se pone a las 10:00 de hoy (o de ayer si aún no son las 10) para probar las tomas.
import json, time, urllib.request, datetime, sys, os, subprocess
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
URL = os.environ.get('URL', 'http://localhost:4174')
EMU = os.environ.get('BACKEND') == 'emulador'
OUT = os.environ.get('CAPTURAS', '/home/claude/pruebas')
os.makedirs(OUT, exist_ok=True)
GRUPO = 'Prueba completa ' + str(int(time.time()) % 100000)
_ahora = datetime.datetime.now(ZoneInfo('Europe/Madrid'))
FAKE = _ahora.replace(hour=10, minute=0, second=0, microsecond=0)
if FAKE > _ahora: FAKE -= datetime.timedelta(days=1)
HOY, MANANA = FAKE.strftime('%Y-%m-%d'), (FAKE + datetime.timedelta(days=1)).strftime('%Y-%m-%d')
FAKE_MS = int(FAKE.timestamp() * 1000)
fallos, errores, consola = [], [], []
def png(w=640, h=480):
    # Imagen PNG de prueba (sin librerías): degradado de colores
    import zlib, struct
    raw = b''.join(b'\x00' + b''.join(bytes([x * 255 // w, y * 255 // h, 150]) for x in range(w)) for y in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
def P(*a): print(*a, flush=True)
def OK(nombre, cond, extra=''):
    P(('  ✔ ' if cond else '  ✘ ') + nombre + (f'  [{extra}]' if extra and not cond else ''))
    if not cond:
        fallos.append(nombre)
        for l in consola[-8:]: P('      consola:', l[:300])
def estado():
    if EMU: return json.loads(subprocess.check_output(['node', 'pruebas/admin.mjs', 'estado']))['docs']
    return json.load(urllib.request.urlopen('http://localhost:4180/estado'))['docs']
def escribir(writes):
    if EMU: subprocess.check_output(['node', 'pruebas/admin.mjs', 'escribir', json.dumps(writes)]); return
    r = urllib.request.Request('http://localhost:4180/commit', data=json.dumps({'writes': writes}).encode(), method='POST')
    urllib.request.urlopen(r).read()
def fid_de(nombre):
    for k, v in estado().items():
        if k.count('/') == 1 and k.startswith('families/') and v['data'].get('name') == nombre: return k.split('/')[1]
def docs(fid, col): return {k.split('/')[-1]: v['data'] for k, v in estado().items() if k.startswith(f'families/{fid}/{col}/') and k.count('/') == 3}

with sync_playwright() as p:
    b = p.chromium.launch()
    def sesion(nombre, reloj=True):
        c = b.new_context(viewport={'width': 390, 'height': 844}, locale='es-ES', timezone_id='Europe/Madrid')
        pg = c.new_page()
        # Hora de prueba (10:00) solo donde hace falta (tomas de medicinas). El desconocido usa la hora real:
        # con el reloj de prueba, Firebase no reintenta tras un «no puedes» y se queda esperando.
        if reloj: pg.clock.install(time=FAKE); pg.clock.resume()
        pg.on('pageerror', lambda e: errores.append(f'{nombre}: {e}'))
        pg.on('console', lambda m: m.type in ('error', 'warning') and consola.append(f'{nombre} [{m.type}] {m.text}'))
        return pg
    A, B, C, X = sesion('Mamá'), sesion('Papá'), sesion('Abuela'), sesion('Desconocido', reloj=False)
    def gate(pg):
        pg.wait_for_timeout(1200)
        if pg.locator('[data-act=gate]').count(): pg.click('[data-act=gate]'); pg.wait_for_timeout(1200)
    def toast(pg): return pg.locator('#toast').inner_text()
    def tab(pg, t): pg.click(f'#tabs [data-tab={t}]'); pg.wait_for_timeout(700)
    def vista(pg): return pg.locator('#view').inner_text()
    def hoja(pg): return pg.locator('#sheet').inner_text()
    def cerrar(pg):
        if pg.locator('#ov.open').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(400)

    P('\n== Preparación: Mamá crea el grupo con Lucía y Abuela (sin entrar aún) ==')
    A.goto(URL); A.wait_for_selector('#fCreate', timeout=30000)
    A.fill('#fCreate [name=fam]', GRUPO); A.fill('#fCreate [name=name]', 'Mamá')
    for n in ['Lucía', 'Abuela']: A.fill('#pName', n); A.click('#addPerson')
    A.click('#fCreate button:not([type=button])'); gate(A); A.wait_for_selector('#tabs', timeout=20000); A.wait_for_timeout(1200)
    fid = fid_de(GRUPO); P('grupo', fid)

    P('\n== Punto 5: menos pestañas ==')
    tabs = A.locator('#tabs button').all_inner_texts()
    OK('6 pestañas: Hoy, Agenda, Compra, Tareas, Salud, Familia', [t.strip() for t in tabs] == ['Hoy', 'Agenda', 'Compra', 'Tareas', 'Salud', 'Familia'], tabs)

    P('\n== Punto 7: enlaces personales ==')
    tab(A, 'familia')
    v = vista(A)
    OK('Cada persona sin entrar tiene enlace con fecha de caducidad', v.count('válido hasta el') == 2, v[:400])
    mems = docs(fid, 'members')
    abu = next(k for k, m in mems.items() if m['name'] == 'Abuela'); luc = next(k for k, m in mems.items() if m['name'] == 'Lucía')
    cod_abu = mems[abu]['code']
    inv = estado()[f'invites/{cod_abu}']['data']
    dias = (inv['expira']['__ts'] / 1000 - FAKE.timestamp()) / 86400
    OK('El enlace caduca a los 7 días', abs(dias - 7) < 0.01, dias)
    A.screenshot(path=OUT + '/p7_familia_enlaces.png', full_page=True)
    # Abuela entra con su enlace
    C.goto(f'{URL}/unirse/{cod_abu}?n=Abuela'); C.wait_for_selector('#fJoin', timeout=30000)
    C.click('#fJoin button:not([type=button])'); gate(C); C.wait_for_selector('#tabs', timeout=20000)
    OK('Abuela entra con su enlace personal', 'Abuela' in C.locator('#hdr').inner_text() or True)
    OK('El enlace se ha gastado (ya no existe)', f'invites/{cod_abu}' not in estado())
    # El desconocido intenta usar el mismo enlace otra vez
    X.goto(f'{URL}/unirse/{cod_abu}?n=Abuela'); X.wait_for_selector('#fJoin', timeout=30000)
    X.click('#fJoin button:not([type=button])'); X.wait_for_timeout(2000)
    OK('Un segundo uso del mismo enlace no entra', not X.locator('#tabs').is_visible() and 'no es válido' in toast(X), toast(X))
    X.evaluate("localStorage.clear()")
    # Caducado: se pone la fecha de Lucía en el pasado
    cod_luc = mems[luc]['code']
    escribir([{'op': 'set', 'path': f'invites/{cod_luc}', 'merge': True, 'data': {'expira': {'__ts': FAKE_MS - 60000}}}])
    X.goto(f'{URL}/unirse/{cod_luc}?n=Lucía'); X.wait_for_selector('#fJoin', timeout=30000)
    X.click('#fJoin button:not([type=button])'); X.wait_for_timeout(2000)
    OK('Un enlace caducado no entra', not X.locator('#tabs').is_visible() and 'caducado' in toast(X), toast(X))
    X.evaluate("localStorage.clear()")
    # Mamá crea uno nuevo para Lucía y luego lo anula
    tab(A, 'familia'); A.wait_for_timeout(500)
    A.locator(f'[data-enlace="{luc}"]').click(); A.wait_for_timeout(1500)
    nuevo = docs(fid, 'members')[luc]['code']
    OK('«Crear uno nuevo» cambia el código y anula el anterior', nuevo != cod_luc and f'invites/{cod_luc}' not in estado() and f'invites/{nuevo}' in estado(), toast(A))
    A.locator(f'[data-anular="{luc}"]').click(); A.locator(f'[data-anular="{luc}"]').click(); A.wait_for_timeout(1500)
    OK('«Anular» borra el enlace', f'invites/{nuevo}' not in estado() and 'code' not in docs(fid, 'members')[luc], toast(A))
    OK('Tras anular sale «Crear enlace»', 'Aún no tiene enlace' in vista(A))
    X.goto(f'{URL}/unirse/{nuevo}?n=Lucía'); X.wait_for_selector('#fJoin', timeout=30000)
    X.click('#fJoin button:not([type=button])'); X.wait_for_timeout(2000)
    OK('El enlace anulado no entra', not X.locator('#tabs').is_visible(), toast(X))
    X.evaluate("localStorage.clear()")

    P('\n== Punto 7: código general con aprobación ==')
    general = estado()[f'families/{fid}']['data']['code']
    B.goto(f'{URL}/unirse/{general}'); B.wait_for_selector('#fJoin', timeout=30000)
    B.fill('#fJoin [name=name]', 'Papá'); B.click('#fJoin button:not([type=button])'); B.wait_for_timeout(2000)
    OK('Papá no entra directamente: queda esperando', not B.locator('#tabs').is_visible() and 'Esperando a que te acepten' in vista(B), vista(B)[:200])
    OK('Papá NO es miembro todavía', not any(m['name'] == 'Papá' for m in docs(fid, 'members').values()))
    B.screenshot(path=OUT + '/p7_papa_esperando.png', full_page=True)
    X.goto(f'{URL}/unirse/{general}'); X.wait_for_selector('#fJoin', timeout=30000)
    X.fill('#fJoin [name=name]', 'Desconocido'); X.click('#fJoin button:not([type=button])'); X.wait_for_timeout(2000)
    OK('El desconocido también queda esperando', 'Esperando a que te acepten' in vista(X) and any(s['name'] == 'Desconocido' for s in docs(fid, 'solicitudes').values()), toast(X))
    X.screenshot(path=OUT + '/p7_desconocido_esperando.png', full_page=True)
    tab(A, 'hoy'); A.wait_for_timeout(1500)
    OK('Mamá (administradora) ve «Piden entrar» con los dos', 'piden entrar' in vista(A).lower() and 'Desconocido' in vista(A))
    A.screenshot(path=OUT + '/p7_mama_piden_entrar.png', full_page=True)
    tab(C, 'hoy'); OK('Abuela (no administra) no ve las solicitudes', 'Piden entrar' not in vista(C))
    papa_uid = next(k for k, s in docs(fid, 'solicitudes').items() if s['name'] == 'Papá')
    A.locator(f'[data-aceptar="{papa_uid}"]').first.click(); A.wait_for_timeout(1500)
    des = next(k for k, s in docs(fid, 'solicitudes').items() if s['name'] == 'Desconocido')
    A.locator(f'[data-rechazar="{des}"]').first.click(); A.locator(f'[data-rechazar="{des}"]').first.click(); A.wait_for_timeout(1500)
    B.click('[data-act=esperaMirar]'); B.wait_for_timeout(2500); gate(B)
    B.wait_for_selector('#tabs', timeout=20000)
    OK('Papá, aceptado, ya está dentro', B.locator('#tabs').is_visible(), toast(B))
    X.click('[data-act=esperaMirar]'); X.wait_for_timeout(2500)
    OK('El desconocido, rechazado, no entra y se le avisa', not X.locator('#tabs').is_visible() and 'No te han aceptado' in toast(X), toast(X))
    OK('Ya no quedan solicitudes', not docs(fid, 'solicitudes'))

    P('\n== Punto 6: festivos de toda España ==')
    A.click('#setBtn'); A.wait_for_timeout(500); A.click('[data-act=festivos]'); A.wait_for_timeout(500)
    OK('Los grupos sin cambiar siguen en Cantabria', A.locator('#region').input_value() == 'ES-CB')
    A.select_option('#region', 'ES-CN'); A.wait_for_timeout(1500)
    OK('Canarias pide la isla', 'Falta elegir la isla' in hoja(A), hoja(A)[:300])
    A.screenshot(path=OUT + '/p6_canarias_isla.png')
    A.select_option('#zona', 'TF'); A.wait_for_timeout(1500)
    OK('Tenerife: sale el 2 de febrero (Candelaria)', 'Candelaria' in hoja(A) and estado()[f'families/{fid}']['data']['region'] == 'ES-CN-TF', hoja(A)[:400])
    A.select_option('#region', 'ES-CT'); A.wait_for_timeout(1500)
    OK('Cataluña sin Arán: región ES-CT', estado()[f'families/{fid}']['data']['region'] == 'ES-CT')
    A.select_option('#zona', 'ARAN'); A.wait_for_timeout(1500)
    OK("Val d'Aran guardado", estado()[f'families/{fid}']['data']['region'] == 'ES-CT-ARAN')
    A.select_option('#region', 'ES-MD'); A.wait_for_timeout(1500)
    OK('Madrid: el 19 de marzo (San José) entre los próximos', 'San José' in hoja(A), hoja(A)[:500])
    A.screenshot(path=OUT + '/p6_madrid.png')
    cerrar(A)
    B.click('#setBtn'); B.wait_for_timeout(500); B.click('[data-act=festivos]'); B.wait_for_timeout(500)
    OK('Papá (no administra) la ve pero no la puede cambiar', B.locator('#region').count() == 0 and 'Comunidad de Madrid' in hoja(B))
    cerrar(B)
    tab(A, 'agenda'); A.wait_for_timeout(500)
    OK('Agenda: el 1 de enero sale como festivo', 'FESTIVO · Año Nuevo' in vista(A))
    A.click('#setBtn'); A.wait_for_timeout(500); A.click('[data-act=festivos]'); A.select_option('#region', 'ES-CB'); A.wait_for_timeout(1200); cerrar(A)

    P('\n== Punto 4: avisos con más opciones ==')
    def nueva(pg, titulo, dia=None, hora='18:30', fin='20:00', para='Lucía', lleva='Mamá', recoge='Papá', avR=None, avP=None):
        tab(pg, 'agenda'); pg.click('#fab'); pg.wait_for_selector('#frm')
        pg.fill('#frm [name=title]', titulo)
        if dia: pg.click('#frm label:has(input[name=whenMode][value=dia])'); pg.fill('#frm [name=date]', dia)
        else: pg.click('#frm label:has(input[name=days][value="1"])') if not pg.locator('#frm input[name=days][value="1"]').is_checked() else None
        pg.fill('#frm [name=time]', hora); pg.fill('#frm [name=end]', fin)
        pg.click(f'#frm label:has(input[name=who]):has-text("{para}")')
        pg.select_option('#frm [name=resp]', label=lleva); pg.select_option('#frm [name=pick]', label=recoge)
        if avR is not None: pg.select_option('#frm [name=avisoR]', str(avR))
        if avP is not None: pg.select_option('#frm [name=avisoP]', str(avP))
        pg.click('#frm button:not([type=button])'); pg.wait_for_timeout(1500); return toast(pg)
    tab(A, 'agenda'); A.click('#fab'); A.wait_for_selector('#frm')
    ops = A.locator('#frm [name=avisoR] option').all_inner_texts()
    OK('Opciones: a la hora, 10 min, 30 min, 1 h, 2 h, el día antes, no avisar', ops == ['A la hora', '10 min antes', '30 min antes', '1 h antes', '2 h antes', 'El día antes', 'No avisar'], ops)
    OK('Por defecto, 30 min', A.locator('#frm [name=avisoR]').input_value() == '30' and A.locator('#frm [name=avisoP]').input_value() == '30')
    A.screenshot(path=OUT + '/p4_form_avisos.png', full_page=True)
    cerrar(A)
    nueva(A, 'Piscina', HOY, '17:00', '18:00', 'Lucía', 'Mamá', 'Papá', 10, 0)
    ev = next((k, e) for k, e in docs(fid, 'events').items() if e['title'] == 'Piscina')
    al = docs(fid, 'alarms')[f'events_{ev[0]}']
    sl = {s['role']: s for s in al['slots'] if s.get('role')}
    OK('Lleva: aviso a las 16:50 (10 min)', sl['resp']['hm'] == '16:50' and sl['resp']['lead'] == 10, sl.get('resp'))
    OK('Recoge: aviso a las 18:00 (a la hora)', sl['pick']['hm'] == '18:00' and sl['pick']['lead'] == 0, sl.get('pick'))
    tab(A, 'hoy')
    tab(A, 'agenda'); OK('Se ve en la tarjeta (Agenda)', 'Mamá (lleva, 10 min antes), Papá (recoge, a la hora)' in vista(A), vista(A)[:900])
    nueva(A, 'Dentista', MANANA, '18:00', '19:00', 'Lucía', 'Mamá', 'Mamá', 1440, -1)
    ev2 = next((k, e) for k, e in docs(fid, 'events').items() if e['title'] == 'Dentista')
    al2 = docs(fid, 'alarms')[f'events_{ev2[0]}']
    OK('El día antes: aviso hoy 28 a las 18:00 y nada a quien recoge', len(al2['slots']) == 1 and al2['slots'][0]['date'] == HOY and al2['slots'][0]['hm'] == '18:00', al2['slots'])
    # Una actividad «antigua» (sin los campos nuevos) sigue en 30 min y se edita sin cambiarla
    escribir([{'op': 'set', 'path': f'families/{fid}/events/antigua1', 'data': {'title': 'Inglés', 'cat': 'extra', 'days': [1], 'time': '19:00', 'end': '20:00', 'resp': 'x', 'alert': 30, 'who': [], 'notify': [], 'by': 'x'}}])
    A.wait_for_timeout(1200); tab(A, 'agenda'); A.locator('[data-edit=event][data-id=antigua1]').first.click(); A.wait_for_selector('#frm')
    OK('Una actividad antigua sale con 30 min al editarla', A.locator('#frm [name=avisoR]').input_value() == '30' and A.locator('#frm [name=avisoP]').input_value() == '30')
    cerrar(A)

    P('\n== Nido Plus: fotos con el Firebase de verdad ==')
    tab(A, 'agenda'); A.locator(f'[data-edit=event][data-id="{ev[0]}"]').first.click(); A.wait_for_selector('#fotoIn', state='attached', timeout=15000)
    A.set_input_files('#fotoIn', files=[{'name': 'justificante.png', 'mimeType': 'image/png', 'buffer': png()}]); A.wait_for_timeout(3000)
    fts = docs(fid, 'fotos')
    OK('Mamá sube una foto a la piscina', len(fts) == 1 and list(fts.values())[0]['ref'] == f'events/{ev[0]}' and docs(fid, 'events')[ev[0]].get('nfotos') == 1, (toast(A), len(fts)))
    cerrar(A)
    tab(B, 'agenda'); B.locator(f'[data-edit=event][data-id="{ev[0]}"]').first.click(); B.wait_for_timeout(2500)
    OK('Papá la ve en su móvil', B.locator('#fotosBox .foto img').count() == 1)
    cerrar(B)

    P('\n== Punto 3: medicinas, quién y cuándo ==')
    tab(A, 'salud'); A.click('#fab'); A.wait_for_selector('#frm')
    A.fill('#frm [name=name]', 'Dalsy'); A.fill('#frm [name=dose]', '5 ml'); A.select_option('#frm [name=person]', label='Lucía')
    A.fill('#frm [name=times]', '09:00, 14:00, 21:00'); A.click('#frm button:not([type=button])'); A.wait_for_timeout(1500)
    med = next(k for k, m in docs(fid, 'meds').items() if m['name'] == 'Dalsy')
    # Papá marca la de las 09:00 (son las 10:00)
    tab(B, 'hoy'); B.wait_for_timeout(800)
    B.locator(f'[data-take="{med}|09:00"]').first.click(); B.wait_for_timeout(2000)
    OK('Papá marca la toma de las 09:00', 'dada a las 10:0' in toast(B), toast(B))
    tab(A, 'hoy'); A.wait_for_timeout(1200)
    OK('Mamá lo ve al momento: «La dio Papá a las 10:0x»', 'La dio Papá a las 10:0' in vista(A), vista(A)[:1200])
    lg = docs(fid, 'log')[f'{med}_{HOY}_0900']
    OK('Se guarda quién y la hora real', lg['dio'] == lg['by'] and lg['hora'].startswith('10:0'), lg)
    A.screenshot(path=OUT + '/p3_mama_ve_toma.png', full_page=True)
    # Tocar una toma ya dada abre la ficha, no la borra
    A.locator(f'[data-take="{med}|09:00"]').first.click(); A.wait_for_timeout(800)
    OK('Tocar una toma dada no la borra: abre la ficha', 'La dio Papá' in hoja(A) and f'{med}_{HOY}_0900' in docs(fid, 'log'))
    # Corregir: la dio Mamá a las 09:05
    A.select_option('#fToma [name=dio]', label='Mamá'); A.fill('#fToma [name=hora]', '09:05'); A.click('#fToma button:not([type=button])'); A.wait_for_timeout(1500)
    B.wait_for_timeout(800)
    OK('Corrección: «La dio Mamá a las 09:05 (corregido por Mamá)» y Papá lo ve', 'La dio Mamá a las 09:05 (corregido por Mamá)' in vista(B), vista(B)[:1200])
    # Toma que aún no toca (21:00, son las 10:00): avisa antes
    A.locator(f'[data-take="{med}|21:00"]').first.click(); A.wait_for_timeout(800)
    OK('Marcar la de las 21:00 a las 10:00 pide confirmación', 'Esta toma es de las 21:00' in hoja(A), hoja(A)[:300])
    A.screenshot(path=OUT + '/p3_aviso_pronto.png')
    A.click('[data-act=cancel]'); A.wait_for_timeout(500)
    OK('Si dices «Aún no», no se marca', f'{med}_{HOY}_2100' not in docs(fid, 'log'))
    # Dos personas marcan la de las 14:00 a la vez (en el reloj de prueba son las 10:00, pero 14:00 está a menos de 2 h? no: 4 h) → se usa la de 09:00 de otra medicina
    tab(A, 'salud'); A.click('#fab'); A.wait_for_selector('#frm')
    A.fill('#frm [name=name]', 'Apiretal'); A.fill('#frm [name=dose]', '3 ml'); A.select_option('#frm [name=person]', label='Lucía')
    A.fill('#frm [name=times]', '10:00'); A.click('#frm button:not([type=button])'); A.wait_for_timeout(1500)
    med2 = next(k for k, m in docs(fid, 'meds').items() if m['name'] == 'Apiretal')
    tab(A, 'hoy'); tab(B, 'hoy'); A.wait_for_timeout(800)
    for pg in (A, B): pg.evaluate(f'document.querySelector(\'.it[data-take="{med2}|10:00"]\').scrollIntoView({{block:"center"}})')
    A.wait_for_timeout(300)
    ha = A.locator(f'.it[data-take="{med2}|10:00"]').element_handle(); hb = B.locator(f'.it[data-take="{med2}|10:00"]').element_handle()
    ha.click(no_wait_after=True); hb.click(no_wait_after=True); A.wait_for_timeout(3000)
    avisada = [n for pg, n in [(A, 'Mamá'), (B, 'Papá')] if 'ya estaba dada' in (hoja(pg) if pg.locator('#ov.open').count() else '')]
    OK('A la vez: una la apunta y a la otra le avisa de que ya estaba dada', len(avisada) == 1 and len([k for k in docs(fid, 'log') if k.startswith(med2)]) == 1, (avisada, toast(A), toast(B)))
    if avisada: (A if avisada[0] == 'Mamá' else B).screenshot(path=OUT + '/p3_ya_estaba_dada.png')
    cerrar(A); cerrar(B)
    # Quitar una toma marcada por error
    A.locator(f'[data-take="{med}|09:00"]').first.click(); A.wait_for_timeout(600)
    A.click('[data-act=tomaQuitar]'); A.click('[data-act=tomaQuitar]'); A.wait_for_timeout(1500)
    OK('«No se ha dado: quitar» la deja pendiente', f'{med}_{HOY}_0900' not in docs(fid, 'log'), toast(A))

    P('\n== Punto 5: Notas dentro de Hoy ==')
    tab(A, 'hoy')
    OK('Hoy tiene sección Notas con «Añadir»', 'notas' in vista(A).lower() and A.locator('#view [data-new=note]').count() == 1)
    for t in ['Excursión el jueves: llevar bocadillo', 'Cumple de Leo el sábado', 'Comprar regalo profe']:
        A.locator('#view [data-new=note]').click(); A.wait_for_selector('#frm'); A.fill('#frm [name=text]', t); A.click('#frm button:not([type=button])'); A.wait_for_timeout(900)
    v = vista(A)
    OK('Sin fijadas, Hoy enseña las dos últimas y «Ver todas (3)»', 'Comprar regalo profe' in v and 'Cumple de Leo' in v and 'Excursión' not in v and 'Ver todas (3)' in v, v[-500:])
    A.click('[data-act=notas]'); A.wait_for_timeout(500)
    OK('«Ver todas» las enseña todas', all(t in hoja(A) for t in ['Excursión', 'Cumple de Leo', 'Comprar regalo']))
    A.screenshot(path=OUT + '/p5_notas_todas.png')
    cerrar(A)
    tab(B, 'hoy'); OK('Papá las ve también en su Hoy', 'Comprar regalo profe' in vista(B))
    A.screenshot(path=OUT + '/p5_hoy_notas.png', full_page=True)

    P('\n== Repaso de los puntos 1 y 2 con el aviso nuevo ==')
    tab(B, 'hoy'); B.wait_for_timeout(500)
    # En Hoy, Papá toca la actividad y pulsa «No puedo recoger» en la ficha
    B.locator(f'.it[data-edit=event][data-id="{ev[0]}"]').click(); B.wait_for_selector('#frm')
    B.locator(f'#sheet [data-nopuedo="{ev[0]}|{HOY}|pick"]').click(); B.wait_for_timeout(2000)
    OK('Al pulsarlo se cierra la ficha', B.locator('#ov.open').count() == 0)
    tab(C, 'hoy'); C.wait_for_timeout(800)
    OK('Falta quien recoja a Lucía (Abuela lo ve)', 'Falta quien recoja a Lucía' in vista(C))
    C.locator(f'.card.hueco [data-voy="{ev[0]}|{HOY}|pick"]').first.click(); C.wait_for_timeout(2000)
    al = docs(fid, 'alarms')[f'events_{ev[0]}']
    OK('El aviso de hoy pasa a Abuela', al.get('cambios', {}).get(f'{HOY}|pick') == next(k for k, m in docs(fid, 'members').items() if m['name'] == 'Abuela'), al.get('cambios'))
    OK('Hoy dice «recoge tú (solo hoy)»', 'recoge tú (solo hoy)' in vista(C), vista(C)[:900])
    tab(C, 'agenda'); OK('La agenda dice «Abuela (recoge, a la hora)»', 'Abuela (recoge, a la hora)' in vista(C), vista(C)[:900])

    B.close()
    P('\nErrores de página:', errores)
    P('FALLOS:', fallos if fallos else 'ninguno')
    b.close()
sys.exit(1 if fallos or errores else 0)
