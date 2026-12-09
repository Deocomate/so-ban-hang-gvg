// Kết nối API của máy chủ (cùng tên miền, đường dẫn /api). Phiên đăng nhập lưu token trong trình duyệt.
const FN_RE = /^[a-z_][a-z0-9_]*$/;
const TOKEN_KEY = 'gomsu.token';
const USER_KEY = 'gomsu.user';

// Ghi nhớ đăng nhập → localStorage (còn sau khi đóng trình duyệt); không ghi nhớ → sessionStorage (mất khi đóng)
const area = (persist) => { try { return persist ? localStorage : sessionStorage; } catch (e) { return null; } };
const store = {
  get(k) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v, persist = true) {
    try {
      area(!persist)?.removeItem(k);
      if (v == null) { area(persist)?.removeItem(k); return; }
      area(persist)?.setItem(k, v);
    } catch (e) { /* bỏ qua */ }
  },
};

export function createApiBackend(base = '/api') {
  let token = store.get(TOKEN_KEY);
  let persist = (() => { try { return !sessionStorage.getItem(TOKEN_KEY); } catch (e) { return true; } })();
  let user = null; try { user = JSON.parse(store.get(USER_KEY) || 'null'); } catch (e) { user = null; }
  const listeners = new Set();
  const emit = () => { const s = token ? { user } : null; listeners.forEach((cb) => cb(s)); };
  const setSession = (s) => {
    token = s?.token || null; user = s?.user || null;
    if (s && typeof s.remember === 'boolean') persist = s.remember;
    if (!s) { store.set(TOKEN_KEY, null, true); store.set(USER_KEY, null, true); }
    store.set(TOKEN_KEY, token, persist); store.set(USER_KEY, user ? JSON.stringify(user) : null, persist);
    emit();
  };

  async function request(path, body, { auth = true, method = 'POST' } = {}) {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: 'Bearer ' + token } : {}) },
        body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      });
    } catch (e) {
      throw new Error('Mất kết nối mạng — chưa lưu được. Kiểm tra mạng rồi thử lại.');
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      if (res.status === 401 && auth) setSession(null);
      const err = new Error(data?.error || `Lỗi máy chủ (${res.status}) — vui lòng thử lại.`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  let configP = null;
  return {
    kind: 'api',
    persistent: true,
    config() { return (configP ??= request('/config', null, { auth: false, method: 'GET' }).catch(() => ({}))); },
    async rpc(fn, p = {}) {
      if (!FN_RE.test(fn)) throw new Error('Tên hàm không hợp lệ');
      return request('/rpc/' + fn, p);
    },
    // Tải file cần đăng nhập (vd. PDF tài liệu bán hàng) về dạng Blob
    async fetchBlob(path) {
      let res;
      try { res = await fetch(base + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} }); }
      catch (e) { throw new Error('Mất kết nối mạng — kiểm tra mạng rồi thử lại.'); }
      if (!res.ok) {
        let data = null; try { data = await res.json(); } catch (e) { data = null; }
        if (res.status === 401) setSession(null);
        throw new Error(data?.error || `Lỗi máy chủ (${res.status}) — vui lòng thử lại.`);
      }
      return res.blob();
    },
    async getSession() { return token ? { user } : null; },
    onAuth(cb) { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }; },
    // Xác thực 2 lớp: máy chủ trả {two_factor} khi cần mã 6 số; thiết bị đã xác thực giữ mã thiết bị 30 ngày
    async signIn(email, password, remember = true, otp = null) {
      let device = null; try { device = localStorage.getItem('gomsu.device'); } catch (e) { /* bỏ qua */ }
      const r = await request('/auth/login', { email, password, remember, otp, device_token: device, device_label: navigator.userAgent.slice(0, 120) }, { auth: false });
      if (r.two_factor) return r.two_factor;
      if (r.device_token) { try { localStorage.setItem('gomsu.device', r.device_token); } catch (e) { /* bỏ qua */ } }
      setSession(r);
      return null;
    },
    // Chưa đăng nhập: quên mật khẩu, xem / dùng link trong email
    forgot(email) { return request('/auth/forgot', { email }, { auth: false }); },
    linkInfo(token) { return request('/auth/link-info', { token }, { auth: false }); },
    async resetPassword(token, password) { setSession(await request('/auth/reset', { token, password }, { auth: false })); },
    async acceptInvite(token, password, name) { setSession(await request('/auth/accept-invite', { token, password, name }, { auth: false })); },
    verifyEmail(token) { return request('/auth/verify-email', { token }, { auth: false }); },
    // Tài khoản đang đăng nhập
    async changePassword(oldPassword, password) { setSession(await request('/auth/password', { old_password: oldPassword, password })); },
    async updateProfile(name, phone, username) { const r = await request('/auth/profile', { name, phone, username }); setSession({ token, user: r.user }); },
    requestEmailChange(newEmail, password) { return request('/auth/email', { new_email: newEmail, password }); },
    resendVerify() { return request('/auth/resend-verify', {}); },
    async logoutAll() { setSession(await request('/auth/logout-all', {})); },
    // Lấy lại thông tin tài khoản mới nhất (quyền Tổng quản trị, phải đổi mật khẩu…)
    async refreshMe() { if (!token) return; const r = await request('/auth/me', null, { method: 'GET' }); if (JSON.stringify(r.user) !== JSON.stringify(user)) setSession({ token, user: r.user }); },
    async signOut() { setSession(null); },
  };
}
