(function () {
  const LC = window.LC;
  const root = document.getElementById('app');
  if (LC.app && LC.app.mount) LC.app.mount(root);
  else if (LC.probe) LC.probe.render(root);
  if (LC.probe && LC.probe.autoIntrospect) LC.probe.autoIntrospect();
  try {
    require('uxp').entrypoints.setup({
      panels: {
        classicColor: {
          show() { LC.app && LC.app.onShow && LC.app.onShow(); },
          hide() { LC.app && LC.app.onHide && LC.app.onHide(); },
        },
      },
    });
  } catch (e) { /* browser preview */ }
})();
