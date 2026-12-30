# 0.556.0 이름 있는 CSV 형식

IntelliJ IDEA 2026.3의 **Settings ▸ Tools ▸ CSV Formats**와 DataGrip의 **Settings ▸ Database ▸ CSV Formats**에서 구분 글 형식을 만들고 고친다. 지금까지 이 화면은 보기만 할 수 있었고 네 형식이 정해져 있었다. 화면과 쓰는 규칙은 IntelliJ IDEA 2026.3에서 확인했다.

## 설정 화면

- 처음에는 CSV, TSV, Pipe-separated, Semicolon-separated가 있다. **Add Format**은 TSV와 같은 형식을 맨 끝에, **Copy Format**은 고른 형식의 사본을 넣고 이름을 바로 묻는다. 이름은 F2나 두 번 누르기로 고친다.
- **Up**과 **Down**(Alt+Up, Alt+Down)으로 순서를 바꾼다. 마지막 하나는 지우지 못한다. 저장하지 않은 형식의 이름 뒤에는 `*`가 붙는다.
- **Value separator**와 **Row separator**는 Newline, Space, Tab, Comma, Semicolon, Pipe에서 고르거나 직접 쓴다. **Null value text**는 Undefined, Empty string, `\N`이나 직접 쓴 글이다.
- **Add row prefix/suffix**를 누르면 줄 앞과 뒤에 붙일 글을 쓰는 두 칸이 나온다.
- **Quotation**에는 따옴표 쌍이 여러 개 있을 수 있다. 쓸 때는 첫 쌍을, 읽을 때는 모두 쓴다. 안쪽의 따옴표는 겹쳐 쓰거나 정한 글을 앞에 붙인다.
- **Quote values**는 Never, When needed, Always이다. **Trim whitespaces**는 읽을 때와 쓸 때 모두 앞뒤 빈칸을 지운다.
- **First row is header**를 켜면 머리글 줄만의 규칙(**Header Format**)이 생기고, **First column is header**를 켜면 줄 번호가 앞에 붙는다.
- 오른쪽 위에는 그 형식으로 쓴 글이, 아래에는 그 글을 읽은 표가 바로 나온다.

## 쓰는 곳

- 결과와 데이터 편집기의 **Data Extractors** 목록에 형식들이 정한 순서대로 나온다. 고른 형식으로 복사한다.
- 같은 목록의 **Configure CSV Formats…**는 지금 격자의 첫 줄들을 보여 주는 창을 연다.
- **Export Data**의 Extractor와 **Import Data from File…**의 Format에도 같은 형식이 있다. 형식이 머리글을 가지면 Export Data의 `Add column header`가 켜진 채로 시작한다.
- 파일 확장자는 구분자가 쉼표면 `csv`, 탭이면 `tsv`, 그 밖에는 `txt`다.

## 빈 값을 쓰는 규칙

| Quote values | Null value text | 빈 문자열 | null |
|---|---|---|---|
| When needed | Empty string | `""` | 빈칸 |
| When needed | Undefined | 빈칸 | 빈칸 |
| When needed | `\N` | 빈칸 | `\N` |
| Always | 무엇이든 | `""` | 정한 글, 따옴표 없음 |
| Never | 무엇이든 | 빈칸 | 정한 글 |

이제 처음부터 있는 네 형식도 빈 문자열을 `""`로 써서 null과 구분한다. 0.555.0까지는 둘 다 빈칸이었다.

## 원본과 다르거나 확인하지 못한 것

- 형식은 사용자 설정 `rocketbrain.database.csvFormats`에 저장한다. 원본의 `csvSettings.xml`은 읽거나 쓰지 않는다.
- **Configure CSV Formats…** 창은 원본보다 넓고(640px) 크기를 바꿀 수 없다.
- 형식의 머리글 설정이 Export Data의 처음 값이 되는지는 원본에서 확인하지 못했다.
- 가져올 때, 고치지 않은 네 형식은 파일을 보고 머리글과 빈칸을 짐작하는 지금까지의 방식을 그대로 쓴다. 고치거나 새로 만든 형식은 정한 대로 읽는다.
- Import Data 창의 **Edit Format**은 원본의 동작을 보지 못해 비활성이다.

## 설치본 확인

이 버전은 0.557.0과 함께 묶어 공개한다. [Windows x64 빌드 52845628735](https://github.com/Fenrindale/Rocketbrain/actions/runs/52845628735)의 격리 설치본과 일회용 MySQL 8.4.13에서 **15건**을 확인했다. 형식을 더하고 고쳐 저장하는 것, 미리보기, 결과 창의 추출기 목록과 **Configure CSV Formats…** 창, **Export Data**에서 고른 형식과 실제로 쓰인 파일의 내용을 검사했다.
