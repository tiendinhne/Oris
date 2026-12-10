"""Nội dung các email Oris gửi đi: mỗi thư có bản chữ trơn và bản HTML cùng nội dung.

Viết theo kiểu thư giao dịch để bộ lọc thư rác không nghi ngờ: gọi đúng tên người nhận, nói rõ vì sao họ nhận thư
và nên làm gì nếu không phải họ yêu cầu, không ảnh, không link rút gọn; link hiện đúng địa chỉ thật (chữ hiển thị
và địa chỉ thật khác nhau là dấu hiệu lừa đảo). Nội dung do người dùng nhập (tên, lý do khóa) luôn được escape.
"""
from dataclasses import dataclass
from html import escape

BRAND = "Oris"
FOOTER = "Đây là email tự động từ Oris, vui lòng không trả lời thư này."


@dataclass(frozen=True)
class Email:
    subject: str
    text: str
    html: str
    summary: str  # một dòng, chỉ để ghi log khi không gửi thật (môi trường phát triển, email @example.com)


def _text(name: str, paragraphs: list[str], reason_line: str) -> str:
    return "\n\n".join([f"Chào {name},", *paragraphs, reason_line, f"— {BRAND}\n{FOOTER}"])


def _html(name: str, blocks: list[str], reason_line: str) -> str:
    body = "\n".join(blocks)
    return f"""<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{BRAND}</title></head>
<body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px">
<tr><td style="padding:28px 32px;font-size:15px;line-height:1.6">
<p style="margin:0 0 20px;font-size:20px;font-weight:bold">{BRAND}</p>
<p style="margin:0 0 16px">Chào {escape(name)},</p>
{body}
<p style="margin:24px 0 0;color:#666;font-size:13px">{escape(reason_line)}</p>
</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #eee;color:#888;font-size:12px">{FOOTER}</td></tr>
</table>
</body>
</html>"""


def _p(text: str) -> str:
    return f'<p style="margin:0 0 16px">{escape(text)}</p>'


def otp(name: str, code: str, minutes: int) -> Email:
    intro = "Dùng mã dưới đây để xác minh địa chỉ email và kích hoạt tài khoản Oris của bạn:"
    note = f"Mã có hiệu lực trong {minutes} phút. Vì an toàn, đừng chia sẻ mã này cho bất kỳ ai."
    reason = "Bạn nhận được email này vì địa chỉ này vừa được dùng để đăng ký Oris. " \
             "Nếu không phải bạn, hãy bỏ qua email, tài khoản sẽ không được kích hoạt."
    return Email(
        subject=f"{code} là mã xác minh Oris của bạn",
        text=_text(name, [intro, f"    {code}", note], reason),
        html=_html(name, [
            _p(intro),
            f'<p style="margin:0 0 16px;font-size:30px;font-weight:bold;letter-spacing:6px">{escape(code)}</p>',
            _p(note),
        ], reason),
        summary=f"Mã xác minh {code}, hiệu lực {minutes} phút",
    )


def reset_password(name: str, link: str, minutes: int) -> Email:
    intro = "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Oris của bạn. Mở liên kết sau để đặt mật khẩu mới:"
    note = f"Liên kết có hiệu lực trong {minutes} phút và chỉ dùng được một lần."
    reason = "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này, mật khẩu hiện tại vẫn giữ nguyên."
    safe = escape(link, quote=True)
    return Email(
        subject="Đặt lại mật khẩu tài khoản Oris",
        text=_text(name, [intro, link, note], reason),
        html=_html(name, [
            _p(intro),
            f'<p style="margin:0 0 16px"><a href="{safe}" style="display:inline-block;padding:10px 20px;background:#1a1a1a;'
            f'color:#ffffff;text-decoration:none;border-radius:6px">Đặt lại mật khẩu</a></p>',
            f'<p style="margin:0 0 16px;font-size:13px;color:#666">Nếu nút không bấm được, chép địa chỉ này vào trình duyệt:<br>'
            f'<a href="{safe}" style="color:#1a1a1a;word-break:break-all">{safe}</a></p>',
            _p(note),
        ], reason),
        summary=f"Link đặt lại mật khẩu {link}",
    )


def account_banned(name: str, until: str, reason: str) -> Email:
    intro = f"Tài khoản Oris của bạn đã bị khóa {until}."
    why = f"Lý do: {reason}"
    note = "Trong thời gian này bạn không thể đăng nhập."
    footer_reason = "Bạn nhận được email này vì có thay đổi quan trọng với tài khoản Oris đăng ký bằng địa chỉ này."
    return Email(
        subject="Thông báo về tài khoản Oris của bạn",
        text=_text(name, [intro, why, note], footer_reason),
        html=_html(name, [_p(intro), _p(why), _p(note)], footer_reason),
        summary=f"Tài khoản bị khóa {until}. {why}",
    )
