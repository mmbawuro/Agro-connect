const notificationHeader = document.querySelector('.dashboard-header-actions');
const notificationLogout = notificationHeader?.querySelector('#logout-form');

if (notificationHeader && notificationLogout) {
  const notificationWidget = document.createElement('div');
  notificationWidget.className = 'notification-widget';

  const notificationToggle = document.createElement('button');
  notificationToggle.className = 'notification-toggle';
  notificationToggle.type = 'button';
  notificationToggle.setAttribute('aria-label', 'Notifications');
  notificationToggle.setAttribute('aria-haspopup', 'true');
  notificationToggle.setAttribute('aria-expanded', 'false');
  notificationToggle.setAttribute('aria-controls', 'notification-panel');
  notificationToggle.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const notificationCount = document.createElement('span');
  notificationCount.className = 'notification-count';
  notificationCount.hidden = true;
  notificationToggle.append(notificationCount);

  const notificationPanel = document.createElement('section');
  notificationPanel.className = 'notification-panel';
  notificationPanel.id = 'notification-panel';
  notificationPanel.setAttribute('aria-label', 'Notifications');
  notificationPanel.hidden = true;

  const panelHeader = document.createElement('div');
  panelHeader.className = 'notification-panel-header';
  const panelTitle = document.createElement('h2');
  panelTitle.textContent = 'Notifications';
  const markAllButton = document.createElement('button');
  markAllButton.className = 'notification-mark-all';
  markAllButton.type = 'button';
  markAllButton.textContent = 'Mark all read';
  panelHeader.append(panelTitle, markAllButton);

  const notificationStatus = document.createElement('p');
  notificationStatus.className = 'notification-status';
  notificationStatus.setAttribute('role', 'status');
  notificationStatus.setAttribute('aria-live', 'polite');
  notificationStatus.hidden = true;

  const notificationList = document.createElement('div');
  notificationList.className = 'notification-list';
  notificationList.setAttribute('aria-live', 'polite');
  const loadMoreButton = document.createElement('button');
  loadMoreButton.className = 'notification-load-more';
  loadMoreButton.type = 'button';
  loadMoreButton.textContent = 'Load older notifications';
  loadMoreButton.hidden = true;
  notificationPanel.append(panelHeader, notificationStatus, notificationList, loadMoreButton);
  notificationWidget.append(notificationToggle, notificationPanel);
  notificationHeader.insertBefore(notificationWidget, notificationLogout);

  const notificationState = {
    items: [],
    unreadCount: 0,
    totalPages: 0,
    loadedPage: 0,
    loading: false
  };
  const dateFormatter = new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: { Accept: 'application/json', ...(options.headers || {}) }
    });
    const data = response.status === 204 ? {} : await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    return data;
  }

  function showStatus(message) {
    notificationStatus.textContent = message;
    notificationStatus.hidden = !message;
  }

  async function getCsrfToken() {
    const data = await requestJson('/api/auth/csrf-token');
    if (typeof data.csrfToken !== 'string') {
      throw new Error('Unable to initialize the secure notification action.');
    }
    return data.csrfToken;
  }

  function renderNotifications() {
    const count = notificationState.unreadCount;
    notificationCount.hidden = count === 0;
    notificationCount.textContent = count > 99 ? '99+' : String(count);
    notificationToggle.setAttribute(
      'aria-label',
      count ? `Notifications, ${count} unread` : 'Notifications'
    );
    markAllButton.disabled = count === 0;

    if (notificationState.items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'notification-empty';
      empty.textContent = 'You have no notifications yet.';
      notificationList.replaceChildren(empty);
    } else {
      notificationList.replaceChildren(...notificationState.items.map(renderNotification));
    }
    loadMoreButton.hidden = notificationState.loadedPage >= notificationState.totalPages;
  }

  function renderNotification(notification) {
    const item = document.createElement('article');
    item.className = `notification-item${notification.readAt ? '' : ' is-unread'}`;
    const indicator = document.createElement('span');
    indicator.className = 'notification-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    const content = document.createElement('div');
    content.className = 'notification-item-content';
    const message = document.createElement('p');
    message.textContent = notification.message;
    const time = document.createElement('time');
    const date = new Date(notification.createdAt);
    if (!Number.isNaN(date.getTime())) {
      time.dateTime = date.toISOString();
      time.textContent = dateFormatter.format(date);
    } else {
      time.textContent = 'Date unavailable';
    }
    content.append(message, time);

    if (notification.href) {
      const link = document.createElement('a');
      link.className = 'notification-item-link';
      link.href = notification.href;
      link.setAttribute('aria-label', `${notification.message} Open related item`);
      link.append(indicator, content);
      link.addEventListener('click', (event) => {
        event.preventDefault();
        openNotification(notification, link.href);
      });
      item.append(link);
    } else {
      item.append(indicator, content);
      item.setAttribute('aria-label', notification.readAt ? 'Read notification' : 'Unread notification');
    }
    return item;
  }

  async function loadNotifications({ older = false, silent = false } = {}) {
    if (notificationState.loading) {
      return;
    }
    notificationState.loading = true;
    try {
      const page = older ? notificationState.loadedPage + 1 : 1;
      const data = await requestJson(`/api/notifications?page=${page}`);
      const existing = new Map(notificationState.items.map((item) => [String(item.id), item]));
      for (const item of data.notifications) {
        existing.set(String(item.id), item);
      }
      notificationState.items = [...existing.values()]
        .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
      notificationState.unreadCount = data.unreadCount;
      notificationState.totalPages = data.pagination.totalPages;
      notificationState.loadedPage = older ? page : Math.max(notificationState.loadedPage, 1);
      showStatus('');
      renderNotifications();
    } catch (error) {
      if (!silent) {
        showStatus(error.message || 'Unable to load your notifications.');
      }
    } finally {
      notificationState.loading = false;
    }
  }

  async function openNotification(notification, href) {
    if (!notification.readAt) {
      try {
        const csrfToken = await getCsrfToken();
        await requestJson(`/api/notifications/${encodeURIComponent(notification.id)}/read`, {
          method: 'PATCH',
          headers: { 'X-CSRF-Token': csrfToken }
        });
        notification.readAt = new Date().toISOString();
        notificationState.unreadCount = Math.max(0, notificationState.unreadCount - 1);
        renderNotifications();
      } catch (error) {
        showStatus(error.message || 'Unable to mark this notification as read.');
        return;
      }
    }
    notificationPanel.hidden = true;
    notificationToggle.setAttribute('aria-expanded', 'false');
    window.location.assign(href);
  }

  async function markAllRead() {
    markAllButton.disabled = true;
    try {
      const csrfToken = await getCsrfToken();
      await requestJson('/api/notifications/read-all', {
        method: 'PATCH',
        headers: { 'X-CSRF-Token': csrfToken }
      });
      const readAt = new Date().toISOString();
      notificationState.items = notificationState.items.map((item) => ({ ...item, readAt: item.readAt || readAt }));
      notificationState.unreadCount = 0;
      showStatus('All notifications marked as read.');
      renderNotifications();
    } catch (error) {
      showStatus(error.message || 'Unable to mark notifications as read.');
      markAllButton.disabled = false;
    }
  }

  notificationToggle.addEventListener('click', () => {
    const isOpen = !notificationPanel.hidden;
    notificationPanel.hidden = isOpen;
    notificationToggle.setAttribute('aria-expanded', String(!isOpen));
    if (!isOpen) {
      loadNotifications();
    }
  });
  markAllButton.addEventListener('click', markAllRead);
  loadMoreButton.addEventListener('click', () => loadNotifications({ older: true }));
  notificationPanel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      notificationPanel.hidden = true;
      notificationToggle.setAttribute('aria-expanded', 'false');
      notificationToggle.focus();
    }
  });
  window.addEventListener('agro-connect:notifications-changed', () => {
    loadNotifications({ silent: true });
  });
  document.addEventListener('click', (event) => {
    if (!notificationWidget.contains(event.target) && !notificationPanel.hidden) {
      notificationPanel.hidden = true;
      notificationToggle.setAttribute('aria-expanded', 'false');
    }
  });
  if (window.location.hash) {
    const observer = new MutationObserver(() => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.focus({ preventScroll: true });
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadNotifications({ silent: true });
    }
  }, 30_000);

  loadNotifications({ silent: true });
}
