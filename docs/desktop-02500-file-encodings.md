# Desktop 0.250.0 Editor › File Encodings

설정 창의 Editor › File Encodings 페이지를 원본 DataGrip과 IntelliJ IDEA의 자리, 순서, 목록대로 만들었다. 설정 창 트리와 페이지, 목록의 스크롤 막대도 원본처럼 얇게 했다.

## 원본 기록

- `orig-dg/settings-file-encodings-0250.png`, `.json`, `orig-idea/settings-file-encodings-0248.png`, `.json`: 위에서부터 Global Encoding 단추(83, 높이 24)와 Project Encoding 단추(112)가 긴 이름 뒤 한 열에 있다. 그 아래 145부터 페이지 너비의 경로 표가 273px 높이로 있고, 위에 Add, Remove, Edit 단추 줄(25px)과 Path, Encoding 머리글(25px)이 있다. 빈 표에는 "Encodings are not configured"가 가운데 보인다. 표 6px 아래 네 줄짜리 안내 글, 그 18px 아래 Default encoding for properties files 단추, 그 5px 아래 20px 들여 쓴 Transparent native-to-ascii conversion 체크 상자, 13px 아래 34px 높이의 Create UTF-8 files 목록(with NO BOM)과 그 아래 안내 글이 있다. 제목 뒤에는 프로젝트 표시가 있다.
- `orig-dg/settings-file-encodings-global-popup-0250.png`, `-project-popup-0250.png`, `-properties-popup-0250.png`: 세 단추 모두 같은 목록을 단추 바로 아래, 단추보다 6px 왼쪽에 연다. 목록은 <Default>, ISO-8859-1, US-ASCII, UTF-16, UTF-8, x-windows-949, More이고 열릴 때 첫 줄이 골라져 있다. x-windows-949는 이 Windows의 기본 문자 집합(MS949)이다.
- `orig-dg/settings-file-encodings-project-more-0250.png`, `settings-file-encodings-more-*-0250.png`, `java-charsets-0248.txt`: More는 오른쪽에 자바 실행 환경의 문자 집합 173개를 같은 순서로 열고, 첫 줄 Big5가 골라져 있다. 화면 아래쪽에서는 화면 안에 들어오도록 위로 올라간다.
- `orig-dg/settings-file-encodings-project-iso-0250.png`: Project Encoding을 ISO-8859-1로 바꾸면 단추에 ISO-8859-1이 보이고 Revert changes가 나타난다. properties 기본값은 계속 "<Properties Default: UTF-8>"이다.
- `orig-dg/settings-file-encodings-global-default-0250.png`: Global Encoding에서 <Default>를 고르면 "<System Default: UTF-8>"이 보인다.
- 기록할 때 원본 설정 창에서는 Apply나 OK를 누르지 않고 Escape로 닫았다.

## 바꾼 것

- 새 모듈 `desktop/workbench/rocketbrainFileEncodingsPage.ts`가 페이지를 그린다. 값은 편집기의 `files.encoding`이다. Global Encoding은 사용자 설정, Project Encoding은 작업 공간 설정, properties 파일 기본값은 작업 공간의 properties 언어 설정이다. Apply 전까지는 다른 설정처럼 바뀐 값으로만 남고, 페이지에 Revert changes가 나타난다.
- 단추를 누르면 원본과 같은 목록이 같은 자리에 열린다. 위·아래 화살표, Home, End, Enter, 오른쪽 화살표(More), 왼쪽 화살표와 Escape(닫기)가 동작한다. 편집기가 읽고 쓸 수 없는 문자 집합(US-ASCII, x-windows-949, CESU-8 등)은 자리에 그대로 두고 비활성으로 보인다. UTF-16은 편집기의 UTF-16 BE(바이트 순서 표시 포함), x-UTF-16LE-BOM은 UTF-16 LE다.
- 목록의 시스템 문자 집합은 Windows 시스템 언어로 정한다. 한국어는 x-windows-949, 일본어는 windows-31j, 서유럽 언어는 windows-1252다. Windows가 아니면 넣지 않는다.
- <Default>를 고르면 설정을 지워 물려받는 값을 쓴다. 설정이 없는 Global Encoding은 편집기 기본값 UTF-8로 보이고, 설정이 없는 Project Encoding은 "<System Default: (Global Encoding)>"으로 보인다.
- 원본처럼 properties 파일은 따로 정하지 않으면 UTF-8이다. 확장의 `configurationDefaults`가 properties 언어의 `files.encoding`을 UTF-8로 정한다. 편집기의 properties 언어에는 .properties 말고도 .cfg, .conf, .gitconfig, .editorconfig 같은 파일이 들어 있어 이 파일들도 UTF-8이 기본이다.
- 경로별 인코딩, Transparent native-to-ascii conversion, Create UTF-8 files는 Rocketbrain 동작이 없다. 자리와 기록된 값은 그대로 두고 비활성으로 보인다. 새 UTF-8 파일에는 BOM을 붙이지 않는다는 기록된 값(with NO BOM)은 지금 동작과 같다.
- 안내 글은 Rocketbrain이 실제로 하는 일을 적었다.
- 작업 공간 폴더가 없으면 Project Encoding과 properties 단추는 비활성이다.
- 설정 창 트리, 페이지, 목록의 스크롤 막대를 Font 페이지처럼 화살표 없는 8px 막대로 했다. 0.248.0 설치본에서 트리 스크롤 막대가 원본보다 두꺼웠다.

## 시험

- `test/desktop-workbench-file-encodings.test.js`: 페이지 줄 순서와 기본 표시, 목록 내용과 비활성 줄, More의 173개 문자 집합, 키보드 동작, 서유럽 시스템의 windows-1252, Apply가 사용자·작업 공간·properties 설정에 쓰는 값, <Default>가 설정을 지우는 것, 폴더가 없을 때 비활성, properties 기본값.
- `test/settings-file-encodings-layout.test.js`: 실제 브라우저에서 모듈이 그린 페이지가 원본 좌표와 2.5px 안이고, 목록이 단추 아래 6px 왼쪽에 24px 줄 7개로 열리는지 본다.
- `test/settings-page-title-layout.test.js`: 설정 창 트리와 페이지의 스크롤 막대가 8px이다. 고치기 전에는 15px이었다.

## 남은 차이

- 경로별 인코딩 표의 Add, Remove, Edit는 비활성이다.
- 원본은 Global Encoding에서 <Default>를 고르면 "<System Default: UTF-8>"을 보이지만 Rocketbrain은 편집기 기본값 UTF-8을 보인다.
- 원본 안내 글의 UTF-8 BOM 링크는 넣지 않았다.

## 설치본 결과

CI 실행 49019828479(커밋 48947405)의 설치 파일(SHA-256 5e1bc994…fdbae)을 격리 폴더에 설치하고, 폴더를 연 창에서 두 모드를 확인했다.

- Java 모드와 Database 모드 모두 페이지 위쪽 기준 Global Encoding 단추 43, Project Encoding 단추 72, 경로 표 105–378, 안내 글 384, properties 단추 462, native-to-ascii 체크 상자 491(20px 들여씀), Create UTF-8 files 목록 가운데 546이다. 원본과 같다.
- Project Encoding 단추는 단추 바로 아래 6px 왼쪽에 24px 줄 7개 목록(186px)을 연다. 줄은 <Default>, ISO-8859-1, US-ASCII, UTF-16, UTF-8, x-windows-949, More이고 US-ASCII와 x-windows-949는 비활성, 첫 줄이 골라져 있다. 이 Windows의 시스템 언어(ko)에서 x-windows-949가 나온다. properties 단추도 같은 목록을 같은 자리에 연다.
- More는 목록 오른쪽에 문자 집합 173개를 열고 Big5가 골라져 있다. 창 아래로 넘치지 않게 위로 올라간다.
- Project Encoding에서 ISO-8859-1을 고르면 단추에 ISO-8859-1이 보이고 Revert changes와 Apply가 켜진다. Apply를 누르면 작업 공간 `.vscode/settings.json`에 `"files.encoding": "iso88591"`이 쓰이고, <Default>를 고른 뒤 Apply를 누르면 그 값이 지워진다. properties 기본값은 계속 "<Properties Default: UTF-8>"이다.
- 설정 창 트리와 페이지의 스크롤 막대 너비는 8px이다.
- 폴더 없이 연 창에서는 Project Encoding과 properties 단추가 비활성이다.
- 결함: 목록이 열린 채 Escape를 누르면 목록만 닫히지 않고 설정 창 전체가 닫힌다. 설정 창이 창 전체의 Escape를 먼저 받기 때문이다. 0.251.0에서 목록을 설정 창 뒤에 열어 첫 Escape는 목록만 닫도록 고친다.
- Revert changes가 나타나면 제목 줄이 35px로 1px 늘어난다.
