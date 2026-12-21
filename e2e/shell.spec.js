import { expect, test } from '@playwright/test';

const tokenPayload = Buffer.from(JSON.stringify({
  exp: 4102444800,
  id: 1,
  nombre: 'Usuario QA',
  acceso_cron: 3,
})).toString('base64url');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ token }) => {
    if (sessionStorage.getItem('shell-spec-ready')) return;
    sessionStorage.setItem('shell-spec-ready', '1');
    localStorage.clear();
    localStorage.setItem('datamet_token', token);
    localStorage.setItem('datamet_user', JSON.stringify({ id: 1, usuario: 'qa', nombre: 'Usuario', apellido: 'QA', cargo: 'Técnico', acceso_cron: 3 }));
    localStorage.setItem('datamet_last_view', 'rim');
  }, { token: `header.${tokenPayload}.signature` });

  // Sin backend real: la API responde como servidor no disponible, aunque haya
  // una API levantada en el puerto del proxy (su 401 cerraría la sesión).
  // (Por ruta: `**/api/**` también atraparía módulos de Vite como /src/shared/api/.)
  await page.route(url => url.pathname.startsWith('/api/'), route => route.fulfill({ status: 503, json: { success: false, message: 'Sin simular en la prueba' } }));
});

test('Ctrl+B contrae y expande la barra lateral y recuerda la preferencia', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');

  const sidebar = page.locator('#app-sidebar');
  const nav = page.getByRole('navigation', { name: 'Módulos' });
  await expect(nav.getByRole('button', { name: 'Recepción (RIM)', exact: true })).toBeVisible();

  // Contraída queda la columna de íconos: los apartados siguen a mano.
  const contraida = (ancho) => ancho > 40 && ancho < 100;
  await page.keyboard.press('Control+b');
  await expect.poll(async () => contraida((await sidebar.boundingBox())?.width ?? 0)).toBe(true);
  await expect(page.getByRole('button', { name: /Expandir barra lateral/ })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Cronograma Métrica' })).toBeVisible();

  // Al pasar el mouse por un apartado se ven sus secciones.
  await nav.getByRole('button', { name: 'Recepción (RIM)', exact: true }).hover();
  await expect(nav.getByRole('link', { name: 'Numeración y talonarios' })).toBeVisible();

  await page.reload();
  await expect.poll(async () => contraida((await sidebar.boundingBox())?.width ?? 0)).toBe(true);

  await page.keyboard.press('Control+b');
  await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 0).toBeGreaterThan(200);
  await expect(nav.getByRole('button', { name: 'Cronograma Métrica' })).toBeVisible();
});

test('la barra contraída muestra una sola ficha y la sostiene camino a sus secciones', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Módulos' });
  await expect(nav.getByRole('button', { name: 'Recepción (RIM)', exact: true })).toBeVisible();
  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: /Expandir barra lateral/ })).toBeVisible();

  const fichas = page.locator('.rail-ficha');
  const centro = async (locator) => {
    const caja = await locator.boundingBox();
    return { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 };
  };
  const iconos = nav.getByRole('button');
  const rim = await centro(iconos.first());
  const ultimo = await centro(iconos.last());

  // Cuántas fichas llegan a verse a la vez mientras el mouse recorre la barra.
  await page.evaluate(() => {
    window.fichasJuntas = 0;
    new MutationObserver(() => {
      window.fichasJuntas = Math.max(window.fichasJuntas, document.querySelectorAll('.rail-ficha').length);
    }).observe(document.body, { childList: true, subtree: true });
  });

  // De arriba abajo, rápido: la ficha cambia de ícono en ícono sin apilarse.
  await page.mouse.move(rim.x, rim.y);
  await expect(fichas).toHaveCount(1);
  await page.mouse.move(ultimo.x, ultimo.y, { steps: 12 });
  await expect(fichas).toHaveCount(1);
  expect(await page.evaluate(() => window.fichasJuntas)).toBe(1);

  // En diagonal hacia la última sección de RIM, rozando el ícono de abajo:
  // la ficha de RIM se queda y la sección se alcanza.
  await page.mouse.move(700, 400);
  await expect(fichas).toHaveCount(0);
  await page.mouse.move(rim.x, rim.y);
  const nuevo = nav.getByRole('link', { name: 'Nuevo RIM' });
  await expect(nuevo).toBeVisible();
  const destino = await nuevo.boundingBox();
  await page.mouse.move(destino.x + 12, destino.y + destino.height / 2, { steps: 16 });
  await expect(fichas).toHaveCount(1);
  await expect(nuevo).toBeVisible();

  // Si el mouse se detiene sobre el ícono vecino, la ficha pasa a ser la suya.
  const cronograma = await centro(nav.getByRole('button', { name: 'Cronograma Métrica' }));
  await page.mouse.move(rim.x, rim.y);
  await page.mouse.move(cronograma.x + 8, cronograma.y, { steps: 4 });
  await expect(fichas).toHaveText('Cronograma Métrica');
  expect(await page.evaluate(() => window.fichasJuntas)).toBe(1);
});

test('cada apartado tiene su dirección y el botón Atrás vuelve al anterior', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  // En la raíz se abre el último apartado y la dirección se completa con su pestaña.
  await expect(page).toHaveURL(/\/rim\/registros$/);

  const nav = page.getByRole('navigation', { name: 'Módulos' });
  await nav.getByRole('button', { name: 'Cronograma Métrica' }).click();
  await expect(page).toHaveURL(/\/cronograma$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cronograma Métrica' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/rim\/registros$/);
  // La barra superior nombra el apartado y la sección abierta.
  await expect(page.getByRole('heading', { level: 1, name: /^Recepción \(RIM\) ?: Historial de RIM$/ })).toBeVisible();

  await nav.getByRole('link', { name: 'Numeración y talonarios' }).click();
  await expect(page).toHaveURL(/\/rim\/numeracion$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Recepción \(RIM\) ?: Numeración y talonarios$/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/rim\/registros$/);

  // Una dirección se puede abrir directamente (por ejemplo, desde un correo).
  await page.goto('/sistema/fallas');
  await expect(page.getByRole('heading', { level: 1, name: 'Registro de fallas' })).toBeVisible();
});

test('cada área despliega sus secciones y cada una abre su pestaña', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/rim/numeracion');

  const nav = page.getByRole('navigation', { name: 'Módulos' });
  // El apartado actual llega abierto, con su sección marcada.
  const rim = nav.getByRole('button', { name: 'Recepción (RIM)', exact: true });
  await expect(rim).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Numeración y talonarios' })).toHaveAttribute('aria-current', 'page');

  // Una sola sub-lista abierta: desplegar Calibración cierra la de RIM.
  const calibracion = nav.getByRole('button', { name: 'Calibración' });
  await calibracion.click();
  await expect(calibracion).toHaveAttribute('aria-expanded', 'true');
  await expect(rim).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.getByRole('link', { name: 'Numeración y talonarios' })).toBeHidden();

  await nav.getByRole('button', { name: 'Equipos y patrones' }).click();
  await nav.getByRole('link', { name: 'Inventario de equipos' }).click();
  await expect(page).toHaveURL(/\/calibracion\/equipos$/);
  await expect(nav.getByRole('link', { name: 'Inventario de equipos' })).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(page).toHaveURL(/\/rim\/numeracion$/);
  await expect(rim).toHaveAttribute('aria-expanded', 'true');
});

test('en móvil Ctrl+B abre el menú como panel y Escape lo cierra', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const drawer = page.getByRole('dialog', { name: 'Menú de navegación' });
  await expect(drawer).toBeHidden();

  await page.keyboard.press('Control+b');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Cronograma Métrica' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
});

test('el cambio de tema se aplica a toda la interfaz y persiste', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');

  const canvas = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const lightCanvas = await canvas();
  await expect(page.locator('html')).not.toHaveClass(/dark/);

  await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(canvas).not.toBe(lightCanvas);

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Cambiar a tema claro' })).toBeVisible();
});
