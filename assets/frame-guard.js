// Clickjacking guard for the admin sign-in page. If this page is framed by another site, hide it.
if (window.top !== window.self) document.documentElement.style.display = 'none';
