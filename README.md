# Kho từ tiếng Anh

App học từ vựng tiếng Anh cá nhân: kho tra cứu, ngữ pháp và ôn tập ngắt quãng (FSRS), đồng bộ giữa các máy qua Supabase.

## Mở app

- **Trên mạng:** mở link GitHub Pages của repo này (Settings → Pages hiện link).
- **Trên máy:** bấm đúp `index.html`.
- **Trên điện thoại:** mở link bằng Chrome (Android) hoặc Safari (iPhone), rồi chọn **Thêm vào màn hình chính**. App mở như một ứng dụng riêng và vẫn chạy khi mất mạng (sau lần mở đầu tiên có mạng).

## Các tab

| Tab | Dùng để |
|---|---|
| **Kho từ** | Tab Từ vựng chứa mọi từ đơn, gồm cả thuật ngữ chuyên ngành (có nhãn "chuyên ngành"); tab Chuyên ngành để lọc riêng. Tra khoảng 6.000 từ, cụm từ, thuật ngữ (có hơn 500 thuật ngữ ngành AI) và câu mẫu. Bấm 🔊 để nghe. Mở một từ để xem đủ nghĩa, ví dụ, sửa nội dung, hoặc bấm **Học từ này** để đưa vào lịch ôn. |
| **Ôn tập** | Ôn thẻ đến hạn và học từ mới mỗi ngày. 6 kiểu thẻ: Từ → Nghĩa, Nghĩa → Gõ từ, Nghe → Gõ từ, Điền vào câu, Điền cụm đi kèm (giới từ / collocation), Đổi dạng từ (word family). Ở đầu trang chọn **Học từ** (tất cả, Từ vựng, Cụm từ, Chuyên ngành hoặc từng chuyên ngành, Ngữ pháp) và **Cách học** (trộn theo lịch hoặc chỉ một kiểu thẻ). Chấm bằng 4 nút Lại / Khó / Tốt / Dễ; app tính ngày ôn tiếp theo. |
| **Ghi từ** | Ghi lại từ hoặc cụm từ gặp mà chưa hiểu, kèm câu gặp nó. App cho xem trước nghĩa tiếng Anh. Từ được đồng bộ lên Supabase; khi bạn nhắn Claude "xử lý hộp từ mới", Claude đọc, phân tích, chọn word family, cụm động từ và câu cần học rồi thêm vào kho. |
| **Ngữ pháp** | 59 chủ điểm có giải thích và bài luyện nhanh. Mỗi chủ điểm có nút **Đưa vào lịch ôn** để các câu luyện thành thẻ ôn (3 câu mới mỗi ngày). |
| **Phát âm** | Bảng 44 âm IPA (giọng Anh) có ví dụ và mẹo cho người Việt, 19 nhóm cặp âm tối thiểu, bài Nghe và chọn. |
| **Cài đặt** | Đăng nhập đồng bộ, số từ mới mỗi ngày, mục tiêu nhớ, kiểu thẻ, giọng đọc, sao lưu. |

## Phím tắt khi ôn

- `Space` / `Enter`: lật thẻ, kiểm tra câu gõ, hoặc chấm theo gợi ý
- `1` `2` `3` `4`: Lại, Khó, Tốt, Dễ
- `Ctrl+Z`: hoàn tác lần chấm vừa rồi

## Đồng bộ

Dữ liệu học nằm trong trình duyệt của từng máy. Vào **Cài đặt → Đồng bộ giữa các máy** và đăng nhập (một lần mỗi máy) thì từ đã sửa, thẻ ôn và lịch sử ôn được gửi lên Supabase vài giây sau mỗi thay đổi và kéo về trên máy khác. Mất mạng thì thay đổi được giữ lại và gửi khi có mạng.

Khoá Supabase trong `js/sync.js` là khoá công khai (publishable). Dữ liệu được bảo vệ bằng tài khoản đăng nhập: bảng có Row Level Security, chỉ chủ tài khoản đọc/ghi được. Đăng ký tài khoản mới đã bị tắt trên dự án.

## Cập nhật nội dung

Nội dung gốc được tổng hợp bằng script trong thư mục dự án (không nằm trong repo này):

- Từ vựng: thêm file vào `data/them-moi/` rồi chạy `python tools/build_app_data.py`. Khi mở app, kho tự cập nhật lên bản mới; từ đã sửa trong app được giữ.
- Hộp từ mới: `python tools/hop_tu.py` in ra các từ đang chờ; phần đã phân tích ghi vào `data/them-moi/hop-tu.json`.
- Ngữ pháp: sửa `data/ngu-phap/*.json` rồi chạy `python tools/build_grammar.py`.

Sau khi sửa file, đẩy lên GitHub là trang tự cập nhật sau khoảng 1 phút.
