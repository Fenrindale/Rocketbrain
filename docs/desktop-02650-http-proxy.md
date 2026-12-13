# Desktop 0.265.0 HTTP Proxy

두 모드 설정 창에 원본의 Appearance & Behavior › System Settings › HTTP Proxy 페이지를 넣었다. 세 선택지와 수동 설정의 주소, 예외 목록은 편집기의 프록시 설정에 들어간다. 나머지는 기록된 표시로 비활성이다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-http-proxy-0265.png`, `.json`.
  - Manual proxy configuration을 고른 상태: `-manual-0265.png`, `.json`. 제목 옆에 Revert changes가 나온다.
  - Auto-detect proxy settings를 고른 상태: `-auto-0265.png`.
  - 두 경우 모두 처음 상태(No proxy)로 되돌리고 Escape로 닫았다.
- DataGrip: `orig-dg/settings-http-proxy-0265.png`, `.json`. 줄과 순서가 같고, 페이지가 6px 왼쪽에서 시작해 칸이 6px 넓다.
- 위에서부터 No proxy, Auto-detect proxy settings(줄 오른쪽에 System proxy settings… 링크), 그 아래 자동 설정 파일 상자와 주소 칸, 예시 주석, Clear Passwords가 있다.
- 그다음 Manual proxy configuration 아래에 HTTP와 SOCKS, Host name, Port number(80), No proxy for와 예시 주석, Proxy authentication 상자와 Login, Password, Remember가 있다. 맨 아래가 Check Connection이다.
- 고른 선택지 아래 줄만 켜진다.
- 자리(제목 띠 아래 기준, IntelliJ IDEA): No proxy 59.5, Auto-detect 88.5, 자동 설정 상자 122.5, Clear Passwords 186, Manual 220.5, HTTP·SOCKS 249.5, Host name 284, Port number 324, No proxy for 364, Proxy authentication 419.5, Login 454, Password 494, Remember 528.5, Check Connection 563.

## 바꾼 것

- 트리에서 두 모드 모두 System Settings 아래 Updates 앞에 있다. 원본에는 그 앞에 Data Sharing과 Date Formats가, 그 뒤 Updates까지 Language and Region, Passwords, Server Certificates 같은 페이지가 더 있다(DataGrip은 Kerberos Authentication, IntelliJ IDEA는 Process Elevation도 있다).
- 새 모듈 `desktop/workbench/rocketbrainHttpProxyPage.ts`가 페이지를 그린다.
- 세 선택지.
  - No proxy: `http.proxySupport`를 `off`로 써서 확장의 프록시 지원을 끄고 `http.proxy`를 지운다.
  - Auto-detect proxy settings: 두 설정을 기본값으로 둔다. 편집기가 시스템 설정을 따르는 상태여서 처음에는 이것이 골라져 있다.
  - Manual proxy configuration: `http.proxy`에 `http://호스트:포트` 또는 `socks5://호스트:포트`를 쓴다. No proxy for는 쉼표나 세미콜론으로 나누어 `http.noProxy` 목록에 쓴다.
- 저장된 `http.proxy`가 있으면 Manual로 열리고 그 주소가 줄에 나온다.
- 선택지만 바꿔도 페이지 변경으로 본다. 원본처럼 제목 옆에 Revert changes가 나오고 Apply가 켜진다. 호스트 없이 Manual로 Apply하면 아무것도 쓰지 않고 저장된 선택지로 돌아간다.
- 자동 설정 파일, Clear Passwords, Proxy authentication과 Login, Password, Remember, System proxy settings… 링크, Check Connection은 동작이 없어 비활성이다.
- 예시 주석은 Rocketbrain 문장이다.

## 시험

- `test/desktop-workbench-http-proxy.test.js`
  - 두 모드의 줄 순서, 처음 선택지, 켜진 줄과 비활성 줄을 본다.
  - Manual을 고르면 HTTP, SOCKS, Host name, Port number, No proxy for가 켜진다. Apply 전에는 쓰지 않고, Apply하면 주소와 예외 목록을 쓴다. SOCKS는 `socks5://`로 쓴다.
  - 저장된 SOCKS 주소로 열면 Manual과 그 줄이 나온다. No proxy를 고르고 Apply하면 `off`를 쓰고 주소를 지운다. No proxy에서 Auto-detect로 바꾸면 설정을 지운다.
  - Revert changes가 선택지와 줄을 저장된 값으로 되돌린다.
  - Manual만 고른 상태가 변경 하나로 세어지고, 호스트 없이 Apply하면 쓰지 않는다.
  - 주소 읽기와 쓰기, 예외 목록 나누기를 본다.
- `test/settings-editor-general-layout.test.js`: 두 모드에서 모든 선택지, 상자, 이름, 칸, 단추, 주석의 세로 자리와 왼쪽 끝, 칸과 단추 폭이 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- 오프라인 시험 전체: 5,002개 중 4,662개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 남은 차이

- 원본의 System Settings 아래 다른 페이지(Data Sharing, Date Formats, Language and Region, Passwords, Server Certificates 등)는 아직 없다.
- 프록시 인증, 자동 설정 파일, 연결 확인은 동작이 없다.
- No proxy는 확장의 프록시 지원을 끄는 것이다. 편집기 자체의 요청은 `http.proxy`가 없으면 시스템 설정을 따른다.

## 설치본 결과

- CI 실행 49091344706, 산출물 16667855516. 설치 파일 SHA-256은 `89139991de8a78b960823229f2dff554cfbd01c1877ae9d62145ad8b4713cb69`이다. 제품 0.265.0, 확장 0.305.124로 격리 폴더에 설치했다.
- IntelliJ IDEA 모드, 새 프로필 s116. Ctrl+Alt+S로 설정을 열고 System Settings를 펼쳐 HTTP Proxy를 눌렀다.
  - Auto-detect proxy settings가 골라져 있다. 모든 선택지, 상자, 칸, 단추의 세로 자리와 왼쪽 끝, 폭이 배치 시험의 원본 값과 같다(No proxy 59.5, Host name 칸 284·121·501, Check Connection 563).
  - Manual proxy configuration을 누르자 제목 옆에 Revert changes가 나오고 Apply가 켜지며 "1 pending changes"가 보였다. Host name, Port number, No proxy for가 켜졌다.
  - Host name에 `127.0.0.1`, Port number에 `3128`, No proxy for에 `localhost, *.local`을 치고 Apply하자 settings.json에 `http.proxy: "http://127.0.0.1:3128"`과 `http.noProxy: ["localhost", "*.local"]`이 들어갔다.
  - No proxy를 누르고 Apply하자 `http.proxySupport: "off"`가 들어가고 `http.proxy`가 지워졌다. 설정을 닫았다 다시 열면 No proxy가 골라져 있고 Host name이 비어 비활성이다.
  - Auto-detect proxy settings로 돌리고 Apply하자 `http.proxySupport`가 지워졌다. `http.noProxy`는 남는다.
- DataGrip 모드: 같은 자리이고 칸이 6px 넓다(Host name 507, 자동 설정 파일 351, Login 502). System proxy settings… 링크는 x 479다.
- System proxy settings… 링크와 Check Connection은 누르지 않았다(비활성).
