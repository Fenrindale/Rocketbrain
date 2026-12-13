# Desktop 0.275.0 Appearance & Behavior › System Settings 아래 페이지들

두 모드 설정 창의 System Settings 아래에 원본의 Data Sharing, Date Formats, Language and Region, Passwords, Server Certificates를 넣었다. DataGrip 모드에는 Kerberos Authentication을, IntelliJ IDEA 모드에는 Process Elevation을 더했다. Server Certificates의 상자만 Rocketbrain 설정과 이어지고, 나머지는 비활성이다.

## 원본 기록

- `orig-dg/settings-{data-sharing,date-formats,kerberos,language-region,passwords,server-certificates}-0275.png`, `.json`.
  - 이 줄들이 펼쳐지면 DataGrip 트리가 넓어져서 페이지가 x 259에서 시작하고 폭이 617px다.
- `orig-idea/settings-{data-sharing,date-formats,language-region,passwords,process-elevation,server-certificates}-0275.png`, `.json`.
  - 페이지는 x 265에서 시작하고 폭은 611px다. 페이지 안 배치는 DataGrip과 같다.
  - 오른쪽 끝에 붙는 칸(Passwords의 Database:, PGP 선택, 설정 단추, Server Certificates 목록)은 페이지 폭을 따른다.
- Data Sharing
  - 위에 두 줄 설명이 있다.
  - 그 아래 구분선 제목과 상자 둘(오류 보고 켜짐, 사용 통계 꺼짐)이 있고, 상자마다 여섯 줄 높이의 설명이 붙는다.
- Date Formats
  - Override system date and time format(꺼짐) 아래에 Date format: dd MMM yyyy와 Use 24-hour time(켜짐)이 꺼진 채 있다.
  - 그 아래에 형식으로 쓴 2100년 12월 31일 23:59 예시가 있다.
  - 맨 아래에 Use pretty formatting(켜짐)과 설명이 있다.
- Language and Region
  - Language: English 옆에 "Requires restart"가 있다.
  - Region: Not specified 아래에 세 줄 설명과 링크가 있다.
- Passwords
  - Save passwords: 아래에 In KeePass(골라짐)가 있다.
  - 그 아래 Database: 칸(폴더 아이콘, 그 컴퓨터의 경로), 설정 단추가 있다.
  - Protect master password using PGP key 상자와 꺼진 선택이 있다.
  - 맨 아래가 Do not save, forget passwords after restart다.
- Server Certificates
  - Accept non-trusted certificates automatically(꺼짐)가 있다.
  - 그 아래 Accepted certificates: 목록이 있다. 띠에 Add, Remove가 있고, 비어 있으면 "No certificates"를 보인다.
  - 페이지 아래쪽 가운데에 "No certificate selected"가 있다.
- Kerberos Authentication(DataGrip)
  - Krb5 config: 칸에 빈칸 안내 글과 편집·폴더 아이콘이 있고, 칸 오른쪽에 도움말 아이콘이 있다.
  - 그 아래 경고 아이콘이 붙은 다시 시작 안내가 있다.
  - 상자 둘(Kerberos debug logging, JGSS debug logging, 모두 꺼짐)이 있다.
- Process Elevation(IntelliJ IDEA)
  - 위에 세 문단 설명(여덟 줄 높이)이 있다.
  - Keep UAC authorization for(꺼짐)와 15 min 선택이 있다.
  - Extend the time limit when starting a new process(켜짐, 꺼짐 상태)와 두 줄 설명이 있다.

## 바꾼 것

- 일곱 페이지는 두 모드 트리에서 기록한 순서대로 HTTP Proxy, Updates와 함께 System Settings 아래에 있다.
- 새 모듈 `desktop/workbench/rocketbrainSystemSettingsPages.ts`가 각 페이지의 줄을 정한다.
  - 줄 배치는 Database 페이지들의 모듈을 함께 쓴다.
  - 그 모듈에 라디오 단추, 문단, 칸 안 아이콘, 아이콘 단추, 열 이름 없는 목록을 더했다.
- Server Certificates
  - Accept non-trusted certificates automatically는 Code OSS의 `http.proxyStrictSSL`과 거꾸로 이어진다. 상자를 켜면 서버 인증서 검사를 끈다.
  - 바꾼 값은 Apply 때 사용자 설정에 쓴다. 원래 값으로 돌리면 바꿀 것이 없는 것으로 본다.
  - Rocketbrain은 받아들인 인증서 목록을 따로 두지 않는다. 그래서 목록은 비어 있고 Add, Remove는 비활성이다.
- 기록한 표시를 그대로 두지 않은 곳이 둘 있다. 그대로 두면 Rocketbrain이 하지 않는 일을 하는 것처럼 보이기 때문이다.
  - Data Sharing: Rocketbrain은 오류 보고나 사용 통계를 보내지 않으므로 두 상자가 꺼져 있다. 설명은 그렇게 Rocketbrain의 말로 썼다.
  - Passwords: Rocketbrain은 비밀번호를 자기 암호화 저장소에 둔다. 그래서 두 선택 모두 골라지지 않았고, 풍선에 그 사실을 적었다.
- Data Sharing의 구분선 제목과 상자 이름에서는 원본 회사 이름을 뺐다.
- Passwords의 Database: 칸은 비워 두었다. 그 컴퓨터의 경로를 보이지 않기 위해서다.
- Date Formats 예시의 달 이름은 이 컴퓨터의 언어를 따른다.
- 설명, 안내, 빈칸 안내 글은 모두 Rocketbrain의 말로 썼다. "Requires restart"처럼 짧은 이름은 같다.
- 설정 검색이 일곱 페이지의 줄 이름으로 페이지를 찾는다.

## 0.274.0 차이 고침

- New Trusted Location에서 잘못된 경로나 이미 있는 폴더로 OK를 누르면 입력 초점이 경로 칸에 남는다.
- Trusted Locations 목록에서 줄을 마우스로 골라도 목록이 초점을 가진다. 그래서 바로 Delete, 위아래 화살표, Alt+Insert가 듣는다.
- 목록은 드라이브 글자를 대문자(D:\)로 쓴다. Code OSS는 소문자로 저장한다.

## 시험

- `test/desktop-workbench-system-settings-pages.test.js`
  - Server Certificates: 상자가 `http.proxyStrictSSL`의 반대를 보이는지 확인한다. Apply 때만 쓰고, 되돌리면 바꿀 것이 없다.
  - 나머지 페이지: 두 모드에서 값과 비활성을 확인한다. Passwords의 두 선택이 비어 있고 경로가 없는 것도 본다.
  - Kerberos Authentication은 DataGrip에서, Process Elevation은 IntelliJ IDEA에서 확인한다.
  - 페이지 폭을 따르는 칸의 폭과 자리를 확인한다.
- `test/settings-editor-general-layout.test.js`: 일곱 페이지의 이름, 상자, 라디오, 칸, 선택, 목록, 문단이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`, `test/desktop-workbench-settings-tree.test.js`: 두 모드 트리에서 페이지들이 원본 자리에 있다.

## 설치본 결과

- CI 실행 49127530851, 산출물 16682895815. 설치 파일 SHA-256은 `638611563557204e6bc21206d03cc3b35a34400d43fb8a5d8a320722ef4b4977`이다. 제품 0.275.0, 확장 0.305.134로 격리 폴더에 설치했다.
- 새 프로필 s126에서 두 모드를 봤다.
- 트리
  - IntelliJ IDEA 모드의 System Settings 아래는 Data Sharing, Date Formats, HTTP Proxy, Language and Region, Passwords, Process Elevation, Server Certificates, Updates 순서다.
  - DataGrip 모드는 Process Elevation 대신 HTTP Proxy와 Language and Region 사이에 Kerberos Authentication이 있다.
- 자리
  - IntelliJ IDEA 모드 6페이지, DataGrip 모드 6페이지 모두 원본과 1.5px 안이다.
  - 잰 이름 수는 Data Sharing 9, Date Formats 13, Language and Region 11, Passwords 20, Server Certificates 12, Process Elevation 8, Kerberos Authentication 14다.
  - 잘린 이름은 없다. Process Elevation의 선택 칸에 "15 min"이 다 보인다.
- 켜진 컨트롤은 Server Certificates의 상자 하나뿐이다.
- Server Certificates 동작
  - 상자를 체크하고 Apply를 누르니 "1 changes applied."가 나왔고 사용자 settings.json의 `http.proxyStrictSSL`이 false가 됐다.
  - 다시 풀고 Apply를 누르니 true로 돌아갔다.
- 0.274.0 차이 고침 확인 (DataGrip 모드)
  - New Trusted Location에 "relative"를 넣고 OK를 누르니 안내가 나오고 초점이 경로 칸에 남았다.
  - QA 폴더를 더하고 Apply한 뒤 설정 창을 다시 열자 드라이브 글자가 대문자(D:\)로 보였다.
  - 그 줄을 마우스로 고르자 목록이 초점을 가졌고, Delete 키로 지워졌다. Apply로 목록을 다시 비웠다.

## 남은 차이

- Server Certificates의 상자 말고는 Rocketbrain 동작이 없다.
- Language and Region 설명 끝의 링크는 넣지 않았다. 열 Rocketbrain 문서가 없다.
- Process Elevation 설명의 굵은 글씨는 보통 글씨다.
