const preferenceKey = 'pupu-stock-sidebar-collapsed';

export function initSidebar() {
  const workspace = document.querySelector('#workspace');
  const toggle = document.querySelector('#sidebar-toggle');
  if (!workspace || !toggle) return;
  let collapsed = false;
  try { collapsed = localStorage.getItem(preferenceKey) === 'true'; } catch {}
  const apply = () => {
    workspace.classList.toggle('sidebar-collapsed', collapsed);
    const label = collapsed ? '展开左侧菜单' : '收起左侧菜单';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  };
  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    apply();
    try { localStorage.setItem(preferenceKey, String(collapsed)); } catch {}
  });
  apply();
}
