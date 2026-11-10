const loginNotificationFlag = 'agro-connect:show-login-notifications';

async function showLoginNotifications() {
  let shouldShow;
  try {
    shouldShow = window.sessionStorage.getItem(loginNotificationFlag) === '1';
  } catch (error) {
    console.error('Unable to check login notification state:', error);
    return;
  }
  if (!shouldShow) {
    return;
  }

  try {
    const response = await fetch('/api/notifications?unreadOnly=true', {
      headers: { Accept: 'application/json' }
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    window.sessionStorage.removeItem(loginNotificationFlag);

    const notifications = data.notifications.filter((notification) => !notification.readAt);
    if (!notifications.length) {
      return;
    }

    const popup = document.createElement('section');
    popup.className = 'login-notification-popup';
    popup.setAttribute('role', 'region');
    popup.setAttribute('aria-label', 'Unread notifications');
    popup.setAttribute('aria-live', 'polite');

    const header = document.createElement('div');
    header.className = 'login-notification-header';
    const heading = document.createElement('div');
    heading.className = 'login-notification-heading';
    const title = document.createElement('h2');
    title.textContent = 'Welcome back';
    const summary = document.createElement('p');
    heading.append(title, summary);

    const closeButton = document.createElement('button');
    closeButton.className = 'login-notification-close';
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Cancel and close notifications');
    closeButton.textContent = '×';
    header.append(heading, closeButton);

    const status = document.createElement('p');
    status.className = 'login-notification-status';
    status.setAttribute('role', 'status');
    status.hidden = true;

    const list = document.createElement('div');
    list.className = 'login-notification-list';

    const footer = document.createElement('p');
    footer.className = 'login-notification-footer';
    const unreadCount = Number(data.unreadCount) || notifications.length;
    const extraCount = Math.max(0, unreadCount - notifications.length);
    if (extraCount) {
      footer.textContent = `${extraCount} more unread notification${extraCount === 1 ? '' : 's'} available in your notification center.`;
    }

    popup.append(header, status, list, footer);
    document.body.append(popup);

    function closePopup() {
      popup.remove();
    }

    function renderUnread() {
      summary.textContent = `${notifications.length} unread notification${notifications.length === 1 ? '' : 's'}`;
      list.replaceChildren(...notifications.map(renderNotification));
      if (!notifications.length) {
        closePopup();
      }
    }

    function renderNotification(notification) {
      const card = document.createElement('article');
      card.className = 'login-notification-item';

      const content = document.createElement('div');
      content.className = 'login-notification-content';
      const itemTitle = document.createElement('h3');
      itemTitle.textContent = notification.title || 'Marketplace notification';
      const message = document.createElement('p');
      message.textContent = notification.message;
      content.append(itemTitle, message);

      const markReadButton = document.createElement('button');
      markReadButton.className = 'login-notification-read';
      markReadButton.type = 'button';
      markReadButton.textContent = 'Mark as read';
      markReadButton.addEventListener('click', () => markAsRead(notification, markReadButton));
      card.append(content, markReadButton);
      return card;
    }

    async function markAsRead(notification, button) {
      button.disabled = true;
      status.hidden = true;
      try {
        const tokenResponse = await fetch('/api/auth/csrf-token', {
          headers: { Accept: 'application/json' }
        });
        const tokenData = await tokenResponse.json();
        if (!tokenResponse.ok || typeof tokenData.csrfToken !== 'string') {
          throw new Error(tokenData.error || 'Unable to initialize the secure notification action.');
        }

        const response = await fetch(`/api/notifications/${encodeURIComponent(notification.id)}/read`, {
          method: 'PATCH',
          headers: {
            Accept: 'application/json',
            'X-CSRF-Token': tokenData.csrfToken
          }
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || `Request failed with status ${response.status}`);
        }

        const index = notifications.findIndex((item) => String(item.id) === String(notification.id));
        if (index !== -1) {
          notifications.splice(index, 1);
        }
        window.dispatchEvent(new CustomEvent('agro-connect:notifications-changed'));
        renderUnread();
      } catch (error) {
        status.textContent = error.message || 'Unable to mark this notification as read.';
        status.hidden = false;
        button.disabled = false;
      }
    }

    closeButton.addEventListener('click', closePopup);
    renderUnread();
  } catch (error) {
    console.error('Unable to load login notifications:', error);
  }
}

showLoginNotifications();
