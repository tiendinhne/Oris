"""Nạp tài khoản bot và bài viết đa dạng lên bản deploy (hoặc local) qua API Gateway.

Không cần MOCK_OTP: bot đăng ký bằng email @example.com (auth-service chỉ ghi log, không gửi thư),
script ghi đè mã OTP của riêng tài khoản bot trong auth_db bằng một mã ngẫu nhiên rồi gọi verify-email như người thật,
nên các sự kiện (UserIndexed, PostCreated...) vẫn đi qua RabbitMQ sang Feed / Search / Notification.

Ảnh / video chỉ là liên kết ngoài (Wikimedia, MDN): không tốn dung lượng database. Phần lớn bài chỉ có chữ.

Chạy (PowerShell hoặc bash), cần httpx và psycopg:
    GATEWAY_URL=https://oris-gateway-k9wj.onrender.com \
    AUTH_DATABASE_URL=postgresql://...neon.tech/auth_db?sslmode=require \
    BOT_PASSWORD=... python scripts/seed_bots.py

Chạy lại được: bot đã có thì đăng nhập; bot đã có bài thì không đăng thêm.
"""
import hashlib
import os
import random
import secrets
import sys
import time

import httpx
import psycopg

sys.stdout.reconfigure(encoding="utf-8")
GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
DB = os.environ["AUTH_DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://").replace("?ssl=require", "?sslmode=require")
PW = os.environ["BOT_PASSWORD"]

# (username, tên hiển thị, tiểu sử)
BOTS = [
    ("an.nguyen", "Nguyễn Bình An", "Backend dev ở Sài Gòn. Thích Go, Postgres và cà phê sữa đá"),
    ("bao.tran", "Trần Gia Bảo", "Sinh viên năm 3 CNTT, đang ôn thi và làm đồ án microservices"),
    ("chi.le", "Lê Quỳnh Chi", "Designer UI/UX. Hay vẽ vời, mê màu pastel"),
    ("dung.pham", "Phạm Tiến Dũng", "Fan Man Utd lâu năm. Cuối tuần đá bóng phủi"),
    ("giang.vo", "Võ Hương Giang", "Nấu ăn, làm bánh, chụp đồ ăn bằng điện thoại"),
    ("hai.dang", "Đặng Minh Hải", "Chạy bộ 5 giờ sáng. Mục tiêu: hoàn thành half marathon"),
    ("hoa.bui", "Bùi Thanh Hoa", "Giáo viên tiếng Anh. Chia sẻ mẹo học từ vựng mỗi ngày"),
    ("khanh.do", "Đỗ Quốc Khánh", "DevOps, thích tự động hóa mọi thứ. Docker là chân ái"),
    ("linh.ho", "Hồ Diệu Linh", "Mọt sách, review sách ngắn gọn, không spoil"),
    ("long.ngo", "Ngô Hoàng Long", "Game thủ, streamer nghiệp dư, thích game indie"),
    ("mai.duong", "Dương Tuyết Mai", "Du lịch bụi, đã đi 40/63 tỉnh thành"),
    ("nam.ly", "Lý Thành Nam", "Data analyst. Biểu đồ đẹp là niềm vui"),
    ("ngoc.truong", "Trương Bảo Ngọc", "Học piano, nghe indie Việt, hay đi xem live show"),
    ("phuc.vu", "Vũ Hồng Phúc", "Startup founder, hay viết về sản phẩm và khách hàng"),
    ("quan.dinh", "Đinh Anh Quân", "Mobile dev (Flutter). Đang học thêm Kotlin"),
    ("tam.phan", "Phan Minh Tâm", "Nhiếp ảnh phố, máy film, thích ánh sáng chiều"),
    ("thao.ha", "Hà Phương Thảo", "Sinh viên kinh tế, tập tành đầu tư và quản lý chi tiêu"),
    ("trung.cao", "Cao Đức Trung", "Kỹ sư mạng. Thích giải thích mọi thứ bằng hình vẽ"),
    ("uyen.lam", "Lâm Tú Uyên", "Yoga, thiền, sống chậm một chút"),
    ("vinh.mac", "Mạc Quang Vinh", "Cầu lông mỗi tối thứ 3, 5. Ai rủ là đi"),
    ("yen.chu", "Chu Hải Yến", "Tester. Thấy bug là vui, thấy bug trên production thì không"),
    ("son.kieu", "Kiều Trường Sơn", "Mê phim Hàn và phim tài liệu thiên nhiên"),
    ("thu.luu", "Lưu Minh Thư", "Viết lách, làm podcast nhỏ về tâm lý học"),
    ("kiet.ta", "Tạ Tuấn Kiệt", "Học AI/ML, đang đọc paper mỗi tuần một bài"),
]

W = "https://thumb.wikimedia.org/wikipedia/commons/thumb/"
IMG = {
    "caphe": W + "c/c1/Vietnamese_Iced_Coffee_Ba_Chi_Canteen.jpg/500px-Vietnamese_Iced_Coffee_Ba_Chi_Canteen.jpg",
    "sach": W + "a/a4/Reading_Books_by_a_teenage_girl.jpg/500px-Reading_Books_by_a_teenage_girl.jpg",
    "benthanh": W + "3/30/Ben_Thanh_Market%2C_Saigon_%2816099297403%29.jpg/500px-Ben_Thanh_Market%2C_Saigon_%2816099297403%29.jpg",
    "flan": W + "4/43/Homemade_Flan.jpg/500px-Homemade_Flan.jpg",
    "mua": W + "2/25/Wells-next-the-Sea%2C_view_through_a_rainy_window_-_geograph.org.uk_-_1605323.jpg/500px-Wells-next-the-Sea%2C_view_through_a_rainy_window_-_geograph.org.uk_-_1605323.jpg",
    "pho": W + "5/5d/Pho_Vietnamese_noodle_soup_in_Ho_Chi_Minh_City%2C_Vietnam.jpg/500px-Pho_Vietnamese_noodle_soup_in_Ho_Chi_Minh_City%2C_Vietnam.jpg",
}
VIDEO_HOA = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"


def img(key):
    return [{"type": "IMAGE", "url": IMG[key]}]


# (tác giả, chủ đề, nội dung, media). Chủ đề dùng để chọn câu trả lời phù hợp.
POSTS = [
    # Lập trình / công nghệ
    ("an.nguyen", "tech", "Hôm nay mới thấm câu: index đúng chỗ thì query từ 3 giây xuống 30ms. EXPLAIN ANALYZE là bạn thân #postgres #backend", []),
    ("an.nguyen", "tech", "Viết API mà không có idempotency key cho thao tác thanh toán là đang đánh cược với mạng chập chờn #backend #api", []),
    ("an.nguyen", "tech", "Go hay Rust cho service mới? Team mình chọn Go vì cả nhóm đọc hiểu được trong một tuần #golang #thaoluan", []),
    ("bao.tran", "study", "Đồ án microservices tuần này: tách notification ra service riêng, giao tiếp qua RabbitMQ. Chạy được rồi mừng muốn khóc #microservices #doan", []),
    ("bao.tran", "study", "Ai có tài liệu ôn môn Kiến trúc hướng dịch vụ (SOA) dễ hiểu không, xin với 🙏 #hoclaptrinh #soa", []),
    ("bao.tran", "study", "Mẹo ôn thi: tự giảng lại cho bạn cùng phòng, chỗ nào giảng không trôi là chỗ chưa hiểu #hoctap", []),
    ("khanh.do", "tech", "Healthcheck trong docker-compose + depends_on condition: service_healthy, đỡ hẳn cảnh service khởi động trước database #docker #devops", []),
    ("khanh.do", "tech", "CI chạy 12 phút, cache lại node_modules còn 4 phút. Thời gian của dev là tiền thật đấy #devops #ci", []),
    ("khanh.do", "tech", "Quy tắc của mình: cái gì làm tay lần thứ ba thì viết script #automation", []),
    ("quan.dinh", "tech", "Flutter hot reload vẫn là thứ làm mình nghiện nhất khi làm mobile #flutter #mobile", []),
    ("quan.dinh", "tech", "Học Kotlin coroutines tuần thứ 2: suspend function bắt đầu thấy hợp lý rồi #kotlin #android", []),
    ("yen.chu", "tech", "Bug khó nhất tuần: chỉ xảy ra khi người dùng ở múi giờ UTC+7 và đổi giờ hệ thống. Ai đó cứu mình #testing #bug", []),
    ("yen.chu", "tech", "Viết test cho trường hợp hai người bấm like cùng lúc, phát hiện đếm sai. Test concurrency xứng đáng từng phút #testing #concurrency", []),
    ("yen.chu", "tech", "Tester không phải người phá, tester là người tìm ra chỗ hệ thống đã vỡ sẵn 😌 #testing", []),
    ("trung.cao", "tech", "Giải thích DNS cho người không chuyên: nó là danh bạ điện thoại của Internet, chỉ có điều danh bạ này có cache và đôi khi nói dối #network", []),
    ("trung.cao", "tech", "Ping được mà curl không được? 80% là firewall hoặc proxy, 20% còn lại là bạn gõ sai cổng #network #debug", []),
    ("kiet.ta", "tech", "Paper tuần này: Attention Is All You Need. Đọc lần ba mới hiểu vì sao cần positional encoding #ai #machinelearning", []),
    ("kiet.ta", "tech", "Overfitting giống học tủ: thuộc lòng đề cũ, gặp đề mới là chịu #machinelearning", []),
    ("kiet.ta", "tech", "Dữ liệu sạch quan trọng hơn mô hình xịn. Bài học đắt giá sau 2 tuần train lại #ai #data", []),
    ("nam.ly", "tech", "Biểu đồ tròn với 12 lát cắt không phải là biểu đồ, là bánh pizza bị cắt hỏng #dataviz", []),
    ("nam.ly", "tech", "SQL window function là thứ mình ước được học sớm hơn 2 năm #sql #data", []),
    ("phuc.vu", "startup", "Khách hàng không mua tính năng, họ mua kết quả. Viết lại landing page theo hướng đó, tỉ lệ đăng ký tăng gấp đôi #startup #sanpham", []),
    ("phuc.vu", "startup", "Phỏng vấn 20 người dùng trước khi viết dòng code đầu tiên. Mệt nhưng đỡ làm sai cả tháng #startup", []),
    ("phuc.vu", "startup", "Ra mắt sớm, xấu một chút cũng được, miễn là học được từ người dùng thật #startup #mvp", []),
    ("chi.le", "design", "Khoảng trắng không phải là chỗ trống, nó là thứ giúp mắt người đọc được nghỉ #uiux #design", []),
    ("chi.le", "design", "Nút bấm trên điện thoại tối thiểu 44px. Ngón tay người không phải con trỏ chuột #uiux #mobile", []),
    ("chi.le", "design", "Đang làm dark mode cho app: không phải cứ đảo màu là xong, độ tương phản phải đo lại hết #design #darkmode", []),
    # Đồ ăn
    ("giang.vo", "food", "Bánh flan hôm nay mịn không lỗ khí nhờ hấp lửa nhỏ và lọc trứng 2 lần #nauan #lambanh", img("flan")),
    ("giang.vo", "food", "Công thức canh chua cá lóc của mẹ: me chín, thơm, đậu bắp, giá, thêm ngò om là đúng vị miền Tây #nauan #amthuc", []),
    ("giang.vo", "food", "Cuối tuần nấu nồi phở bò, ninh xương 8 tiếng, cả nhà ăn sạch #nauan #pho", img("pho")),
    ("giang.vo", "food", "Hỏi thật: ăn bánh mì ốp la thì chấm xì dầu hay tương ớt? #amthuc #thaoluan", []),
    ("an.nguyen", "food", "Cà phê sữa đá buổi sáng, code không bug, ngày đẹp #caphe #saigon", img("caphe")),
    ("mai.duong", "food", "Bún chả Hà Nội ăn ở Hà Nội vẫn khác hẳn ăn ở nơi khác, chắc do không khí 😄 #amthuc #hanoi", []),
    ("thao.ha", "food", "Tự nấu cơm trưa mang đi làm cả tuần, tiết kiệm được gần 500 nghìn #tietkiem #nauan", []),
    # Du lịch
    ("mai.duong", "travel", "Hà Giang mùa hoa tam giác mạch, đèo Mã Pì Lèng đẹp đến nghẹt thở. Nhớ mang áo ấm #dulich #hagiang", []),
    ("mai.duong", "travel", "Kinh nghiệm đi Phú Quốc tiết kiệm: thuê xe máy, ăn chợ đêm, tránh mùa cao điểm #dulich #phuquoc", []),
    ("mai.duong", "travel", "Chợ Bến Thành sáng sớm, trước giờ khách du lịch đến, mới thấy nhịp sống thật #saigon #dulich", img("benthanh")),
    ("mai.duong", "travel", "Đã đi 40/63 tỉnh. Gợi ý cho mình tỉnh tiếp theo nên đi với mọi người ơi #dulich #thaoluan", []),
    ("tam.phan", "travel", "Hội An lúc 5 giờ sáng: không đèn lồng, không người, chỉ có ánh sáng xanh rất nhẹ #hoian #nhiepanh", []),
    ("tam.phan", "photo", "Chụp film dạy mình kiên nhẫn: 36 kiểu, không xem lại, đợi tráng mới biết #nhiepanh #film", []),
    ("tam.phan", "photo", "Ánh sáng đẹp nhất trong ngày là 30 phút trước hoàng hôn. Golden hour không bao giờ làm mình thất vọng #nhiepanh", []),
    ("son.kieu", "travel", "Đà Lạt mùa mưa vẫn đẹp, chỉ cần một quán cà phê có cửa kính và một cuốn sách #dalat #dulich", img("mua")),
    # Thể thao
    ("dung.pham", "sport", "MU thắng mà xem tim đập chân run. Phút 90+3 mới có bàn, năm nay còn đau tim dài dài #bongda #mu", []),
    ("dung.pham", "sport", "Đá phủi tối qua, 2 bàn 1 kiến tạo, sáng nay không leo nổi cầu thang #bongda", []),
    ("dung.pham", "sport", "Tuyển Việt Nam đá trận tới mấy giờ vậy mọi người? Hẹn xem chung quán quen #bongda #doituyen", []),
    ("hai.dang", "sport", "Chạy 10km dưới 55 phút lần đầu tiên! Ba tháng kiên trì cuối cùng cũng có kết quả #chaybo #running", []),
    ("hai.dang", "sport", "Mẹo cho người mới chạy bộ: chạy chậm đến mức vẫn nói chuyện được. Nhanh không quan trọng bằng đều #chaybo", []),
    ("hai.dang", "sport", "Giày chạy bộ nên thay sau khoảng 600–800km, đừng tiếc kẻo đau gối #chaybo #suckhoe", []),
    ("vinh.mac", "sport", "Cầu lông tối nay sân Phú Thọ, còn thiếu 1 người đánh đôi, ai rảnh vào nhé #caulong", []),
    ("vinh.mac", "sport", "Đánh cầu lông 1 tiếng đốt khoảng 400 kcal, vui hơn chạy máy nhiều #caulong #suckhoe", []),
    ("uyen.lam", "health", "10 phút yoga buổi sáng, cả ngày bớt đau lưng hẳn. Dân văn phòng nên thử #yoga #suckhoe", []),
    ("uyen.lam", "health", "Thiền không phải là làm đầu óc trống rỗng, mà là nhận ra mình đang nghĩ gì #thien #songcham", []),
    ("uyen.lam", "health", "Thử một tuần không xem điện thoại sau 10 giờ tối: ngủ ngon hơn hẳn #suckhoe #songcham", []),
    # Sách, phim, nhạc, game
    ("linh.ho", "book", "Review ngắn 'Nhà giả kim': đọc lúc 18 tuổi thấy hay, đọc lúc 25 tuổi thấy đúng #docsach #review", img("sach")),
    ("linh.ho", "book", "Đang đọc 'Sapiens'. Chương về cách mạng nông nghiệp làm mình nghĩ lại nhiều thứ #docsach", []),
    ("linh.ho", "book", "Mục tiêu năm nay: 24 cuốn sách. Đang ở cuốn thứ 19, còn kịp không nhỉ #docsach #thuthach", []),
    ("linh.ho", "book", "Sách giấy hay Kindle? Mình vẫn thích mùi giấy mới dù Kindle tiện hơn #docsach #thaoluan", []),
    ("son.kieu", "movie", "Vừa xem xong một phim tài liệu về rạn san hô, đẹp và buồn. Ai cũng nên xem một lần #phim #thiennhien", []),
    ("son.kieu", "movie", "Phim Hàn cứ tập 8 là có biến, tập 14 là có khóc. Công thức nhưng vẫn mê #phimhan", []),
    ("ngoc.truong", "music", "Học piano tháng thứ 6: đánh được trọn bài 'River Flows in You', tay trái vẫn hơi run #piano #amnhac", []),
    ("ngoc.truong", "music", "Live show indie cuối tuần, đứng hàng đầu, mất giọng nhưng đáng #amnhac #indie", []),
    ("ngoc.truong", "music", "Playlist làm việc của mình: lo-fi buổi sáng, indie Việt buổi chiều, im lặng khi cần tập trung #amnhac #playlist", []),
    ("long.ngo", "game", "Hollow Knight: chết 47 lần ở một con boss, lần 48 qua được, hét lên lúc 2 giờ sáng #game #indiegame", []),
    ("long.ngo", "game", "Game indie Việt dạo này chất lượng thật sự, ủng hộ nhà phát triển trong nước nào #game #indiegame", []),
    ("long.ngo", "game", "Stream tối nay 9 giờ, chơi tiếp Stardew Valley, ai vào xem trồng dưa thì vào #game #stream", []),
    # Học tập, ngoại ngữ, tài chính
    ("hoa.bui", "english", "Từ vựng hôm nay: 'procrastinate' (trì hoãn). Đặt câu: I procrastinated learning this word for a week 😅 #tienganh", []),
    ("hoa.bui", "english", "Mẹo nhớ từ: học theo cụm chứ đừng học từ đơn. 'make a decision' chứ không phải 'do a decision' #tienganh #hoctap", []),
    ("hoa.bui", "english", "Nghe podcast tiếng Anh tốc độ 0.75x không có gì xấu hổ cả. Quan trọng là nghe đều mỗi ngày #tienganh", []),
    ("thao.ha", "finance", "Quy tắc 50/30/20: 50% chi tiêu thiết yếu, 30% mong muốn, 20% tiết kiệm. Tháng đầu áp dụng hơi khó #taichinh #tietkiem", []),
    ("thao.ha", "finance", "Đầu tư điều đầu tiên là quỹ dự phòng 6 tháng lương. Chưa có thì đừng vội #taichinh", []),
    ("thu.luu", "life", "Podcast tập mới: vì sao chúng ta trì hoãn dù biết là không nên. Spoiler: không phải do lười #tamly #podcast", []),
    ("thu.luu", "life", "Viết nhật ký 5 phút mỗi tối giúp mình ngủ ngon hơn, vì những lo lắng đã nằm trên giấy #songcham #tamly", []),
    ("thu.luu", "life", "Đôi khi 'không' là câu trả lời tốt nhất cho cả mình và người khác #tamly", []),
    # Đời sống, câu hỏi, chuyện vui
    ("bao.tran", "life", "Sáng nay kẹt xe 45 phút trên đường đi học, nghe hết một tập podcast, coi như không phí #saigon #ketxe", []),
    ("dung.pham", "life", "Mưa Sài Gòn: 5 phút trước nắng chang chang, 5 phút sau ngập tới mắt cá #saigon #mua", []),
    ("chi.le", "life", "Mèo nhà mình vừa ngồi lên bàn phím và gửi một email trống cho sếp. Cuộc sống của designer làm việc ở nhà #meo #wfh", []),
    ("khanh.do", "life", "Thứ Sáu, deploy lúc 5 giờ chiều. Mọi người cầu nguyện giúp mình 🙏 #devops #fridaydeploy", []),
    ("yen.chu", "life", "Tìm được bug trong lúc demo cho khách. Ít nhất thì nó không xảy ra trên production 🥲 #testing", []),
    ("an.nguyen", "life", "Câu hỏi muôn thuở: tối nay ăn gì? #thaoluan", []),
    ("nam.ly", "life", "Mua cây về nuôi trên bàn làm việc, 2 tuần rồi vẫn sống. Thành tựu lớn của năm #caycanh", []),
    ("tam.phan", "photo", "Hoa trong vườn nhà bạn nở rộ, quay vội một đoạn ngắn #hoa #thiennhien", [{"type": "VIDEO", "url": VIDEO_HOA}]),
    ("mai.duong", "travel", "Hỏi nhanh: đi Sa Pa tháng 12 có lạnh lắm không, cần mang gì? #dulich #sapa", []),
    ("kiet.ta", "tech", "Ai muốn lập nhóm đọc paper AI mỗi tuần không? Mỗi người trình bày 15 phút #ai #hoctap", []),
    ("quan.dinh", "study", "Học lập trình mobile nên bắt đầu từ native hay cross-platform? Mình nghiêng về Flutter cho người mới #hoclaptrinh #mobile", []),
    ("hoa.bui", "life", "Học sinh hỏi: 'Cô ơi tiếng Anh có khó không?' Mình: 'Khó như tiếng Việt với người nước ngoài thôi em' 😄 #tienganh", []),
    ("trung.cao", "life", "Wifi nhà chậm? Thử đổi kênh 2.4GHz sang 1, 6 hoặc 11. Không ăn thua thì mua router mới 😅 #network #meovat", []),
    ("phuc.vu", "life", "Ngày dài: 3 cuộc họp, 1 khách hàng khó, 0 dòng code. Startup là vậy #startup", []),
    ("uyen.lam", "life", "Uống đủ 2 lít nước mỗi ngày là thói quen rẻ nhất để khỏe hơn #suckhoe", []),
    ("ngoc.truong", "life", "Ai có quán cà phê yên tĩnh ở quận 3 để ngồi làm việc cả buổi chiều không? #caphe #saigon", []),
    ("long.ngo", "life", "Đi ngủ lúc 2 giờ sáng vì 'chơi thêm một trận nữa thôi' 🫠 #game", []),
    ("son.kieu", "life", "Cuối tuần lý tưởng: ngủ nướng, phở sáng, phim chiều, tối đi dạo #cuoituan", []),
    ("thao.ha", "life", "Tháng này lỡ mua 3 cái áo không cần thiết. Quy tắc 50/30/20 khóc thét 😅 #taichinh", []),
    ("linh.ho", "life", "Hiệu sách cũ ở đường Trần Nhân Tôn vẫn là nơi mình thích nhất Sài Gòn #docsach #saigon", []),
    ("vinh.mac", "life", "Đánh cầu xong đi ăn hủ tiếu đêm, ăn lại hết số calo vừa đốt #caulong #amthuc", []),
    ("giang.vo", "life", "Bí quyết rau luộc xanh: nước sôi già, thêm chút muối, vớt ra ngâm nước đá #nauan #meovat", []),
    ("hai.dang", "life", "Trời Sài Gòn 5 giờ sáng mát hiếm có, chạy mà không muốn dừng #chaybo #saigon", []),
    ("bao.tran", "study", "Vừa demo đồ án cho thầy, hệ thống chạy trơn tru. Cả nhóm đi ăn mừng thôi! #doan #microservices", []),
]

REPLIES = {
    "tech": ["Chuẩn luôn, mình cũng từng dính y chang", "Lưu lại để đọc kỹ, cảm ơn bạn", "Có repo mẫu không bạn ơi?",
             "Kinh nghiệm xương máu đây rồi", "Team mình cũng đang gặp vấn đề này"],
    "study": ["Cố lên bạn ơi!", "Mình cũng đang làm đồ án giống vậy nè", "Xin tài liệu với 🙏", "Chúc nhóm bạn điểm cao"],
    "design": ["Đồng ý 100%", "Bài học quý cho dev như mình", "Có ví dụ trước/sau không bạn?"],
    "startup": ["Thấm quá", "Câu này nên in ra dán bàn làm việc", "Phỏng vấn người dùng thế nào cho hiệu quả vậy bạn?"],
    "food": ["Nhìn ngon quá!", "Cho xin công thức với", "Đói rồi đó 🤤", "Cuối tuần thử làm theo mới được"],
    "travel": ["Đẹp quá, lưu lại cho chuyến sau", "Đi tháng mấy là đẹp nhất vậy bạn?", "Ghen tị ghê 😄", "Thêm vào danh sách phải đi"],
    "photo": ["Màu ảnh đẹp quá", "Chụp máy gì vậy bạn?", "Ánh sáng chuẩn luôn"],
    "sport": ["Quá đỉnh!", "Hôm nào rủ mình với", "Cố lên, sắp tới mục tiêu rồi", "Xem mà hồi hộp theo"],
    "health": ["Mai mình thử liền", "Cảm ơn, đúng thứ mình cần", "Duy trì được là giỏi lắm"],
    "book": ["Cuốn này mình cũng thích", "Thêm vào danh sách đọc rồi", "Review ngắn mà đủ ý ghê"],
    "movie": ["Tên phim là gì vậy bạn?", "Xem rồi, hay thật", "Cuối tuần này cày liền"],
    "music": ["Giỏi quá!", "Cho mình xin playlist", "Hôm nào đi live show chung nha"],
    "game": ["Game này đỉnh thật", "Hẹn tối nay vào xem stream", "Mình kẹt ở đó cả tuần 😂"],
    "english": ["Hay quá cô ơi", "Lưu lại học dần", "Mẹo này hiệu quả thật"],
    "finance": ["Áp dụng được thì tốt quá", "Khó nhất là phần 20% tiết kiệm 😅", "Bài hữu ích"],
    "life": ["Đồng cảm ghê 😄", "Y chang mình luôn", "Haha thật sự", "Cuộc sống mà bạn", "Chuẩn không cần chỉnh"],
}
REPORT_REASONS = ["SPAM", "OTHER"]

random.seed(20261208)
c = httpx.Client(base_url=GW, timeout=120)


def call(method, path, token=None, **kw):
    time.sleep(0.06)  # Gateway giới hạn 20 request/giây mỗi IP
    for attempt in range(3):
        try:
            return c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else None, **kw)
        except httpx.HTTPError as e:  # service đang ngủ trên Render free: chờ rồi thử lại
            print(f"  ! {method} {path}: {type(e).__name__}, thử lại...")
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{method} {path} lỗi sau 3 lần thử")


def set_known_otp(email: str) -> str:
    """Ghi đè mã OTP chưa dùng của bot bằng một mã ngẫu nhiên mình biết (chỉ đụng tới tài khoản @example.com)."""
    assert email.endswith("@example.com")
    code = f"{secrets.randbelow(10**6):06d}"
    with psycopg.connect(DB) as conn:
        n = conn.execute(
            "UPDATE email_otps SET code_hash = %s, attempts = 0, expires_at = now() + interval '10 minutes' "
            "WHERE used_at IS NULL AND user_id = (SELECT id FROM users WHERE email = %s)",
            (hashlib.sha256(code.encode()).hexdigest(), email)).rowcount
    if n == 0:
        raise RuntimeError(f"Không có OTP chưa dùng cho {email}")
    return code


def bot_token(username, name, bio):
    email = f"{username}@example.com"
    r = call("POST", "/api/auth/auth/register", json={"email": email, "username": username, "display_name": name, "password": PW})
    if r.status_code not in (201, 409):
        raise RuntimeError(f"Đăng ký {username}: {r.status_code} {r.text}")
    if r.status_code == 409:
        r = call("POST", "/api/auth/auth/login", json={"email": email, "password": PW})
        if r.status_code == 200:
            return r.json()["access_token"], False
        if r.json()["detail"]["code"] != "EMAIL_NOT_VERIFIED":
            raise RuntimeError(f"Đăng nhập {username}: {r.status_code} {r.text}")
    r = call("POST", "/api/auth/auth/verify-email", json={"email": email, "code": set_known_otp(email)})
    if r.status_code != 200:
        raise RuntimeError(f"Xác minh {username}: {r.status_code} {r.text}")
    t = r.json()["access_token"]
    call("PATCH", "/api/auth/users/me", t, json={"bio": bio})
    return t, True


def main():
    print(f"Gateway: {GW}")
    tokens = {}
    for u, n, b in BOTS:
        tokens[u], new = bot_token(u, n, b)
        print(f"  {'+ tạo' if new else '= có sẵn'} {u}")
    names = list(tokens)

    # Theo dõi: mỗi bot theo dõi 5-10 bot khác
    for u in names:
        for v in random.sample([x for x in names if x != u], random.randint(5, 10)):
            call("POST", f"/api/auth/users/{v}/follow", tokens[u])
    print("Đã tạo quan hệ theo dõi")

    # Bài viết: bỏ qua bot đã có bài (chạy lại không đăng trùng)
    has_posts = {u: bool(call("GET", f"/api/post/posts/by-user/{u}", tokens[u]).json().get("items")) for u in names}
    posts = []
    for author, topic, text, media in POSTS:
        if has_posts[author]:
            continue
        r = call("POST", "/api/post/posts", tokens[author], json={"content": text, "media": media})
        if r.status_code == 201:
            posts.append((r.json()["id"], author, topic))
        else:
            print(f"  ! đăng bài của {author}: {r.status_code} {r.text[:200]}")
    print(f"Đã đăng {len(posts)} bài")

    # Thích, đăng lại, trả lời: bài nhiều tương tác, bài ít, cho tự nhiên
    for i, (pid, author, topic) in enumerate(posts):
        others = [u for u in names if u != author]
        hot = random.random() < 0.25
        for u in random.sample(others, random.randint(4, 12) if hot else random.randint(0, 5)):
            call("POST", f"/api/post/posts/{pid}/like", tokens[u])
        for u in random.sample(others, random.randint(1, 3) if hot else random.randint(0, 1)):
            call("POST", f"/api/post/posts/{pid}/repost", tokens[u])
        for u in random.sample(others, random.randint(1, 4) if hot else random.randint(0, 2)):
            call("POST", f"/api/post/posts/{pid}/replies", tokens[u], json={"content": random.choice(REPLIES[topic])})
        if (i + 1) % 20 == 0:
            print(f"  tương tác: {i + 1}/{len(posts)} bài")

    # Vài báo cáo để trang quản trị có dữ liệu
    for pid, author, _ in random.sample(posts, min(3, len(posts))):
        reporter = random.choice([u for u in names if u != author])
        reason = random.choice(REPORT_REASONS)
        body = {"reason": reason, **({"description": "Nội dung lặp lại nhiều lần"} if reason == "OTHER" else {})}  # OTHER bắt buộc mô tả
        call("POST", f"/api/post/posts/{pid}/report", tokens[reporter], json=body)

    print(f"Xong: {len(names)} bot, {len(posts)} bài mới. Đăng nhập: <username>@example.com, mật khẩu BOT_PASSWORD")


if __name__ == "__main__":
    main()
