/**
 * Oris – gửi email OTP bằng Gmail của bạn, qua Google Apps Script.
 *
 * Auth Service (EMAIL_WEBHOOK_URL) gửi POST JSON {secret, to, subject, body, html, name} tới Web App này,
 * script kiểm tra secret rồi gửi thư bằng MailApp từ chính tài khoản Google đã triển khai script.
 * Dùng khi nơi chạy chặn cổng SMTP (Render free) và không có dịch vụ gửi mail khác.
 *
 * Cài đặt: xem docs/deploy-free.md, mục "Email OTP qua Google Apps Script".
 * Khóa bí mật đặt ở Project Settings → Script properties, tên WEBHOOK_SECRET (không ghi vào code này).
 */

const MAX_SUBJECT = 200;
const MAX_BODY = 5000;
const MAX_HTML = 20000;

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    if (!secret) return reply_({ ok: false, error: 'WEBHOOK_SECRET chưa được đặt trong Script properties' });
    if (req.secret !== secret) { Logger.log('TU CHOI: secret sai (to=%s)', req.to); return reply_({ ok: false, error: 'unauthorized' }); }

    const to = String(req.to || '').trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return reply_({ ok: false, error: 'invalid recipient' });

    const message = {
      to: to,  // đúng một người nhận: không cho dùng script này để gửi hàng loạt
      subject: String(req.subject || '').slice(0, MAX_SUBJECT),
      body: String(req.body || '').slice(0, MAX_BODY),  // bản chữ trơn, cho trình đọc thư không hiện HTML
      name: String(req.name || 'Oris').slice(0, 60),
    };
    // Có bản HTML thì gửi kèm: thư gồm cả chữ trơn lẫn HTML trông giống thư giao dịch thật, ít bị lọc spam hơn
    if (req.html) message.htmlBody = String(req.html).slice(0, MAX_HTML);
    MailApp.sendEmail(message);
    Logger.log('DA GUI toi %s | subject=%s | con %s thu', to, message.subject, MailApp.getRemainingDailyQuota());
    return reply_({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    Logger.log('LOI: %s', String(err && err.message || err));
    return reply_({ ok: false, error: String(err && err.message || err) });
  }
}

/** Mở link Web App bằng trình duyệt (GET) để biết script đã chạy. Không gửi thư. */
function doGet() {
  return reply_({ ok: true, service: 'oris-mail', remaining: MailApp.getRemainingDailyQuota() });
}

/** Chạy hàm này một lần trong trình soạn thảo để cấp quyền gửi mail và thử gửi một thư cho chính bạn. */
function testSend() {
  const me = Session.getActiveUser().getEmail();
  MailApp.sendEmail(me, 'Oris – thử gửi mail', 'Apps Script gửi mail được rồi.', { name: 'Oris' });
  Logger.log('Đã gửi thư thử tới %s. Còn %s thư hôm nay.', me, MailApp.getRemainingDailyQuota());
}

function reply_(obj) {
  // Apps Script không đặt được mã HTTP: luôn trả 200, kết quả nằm trong trường "ok"
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
