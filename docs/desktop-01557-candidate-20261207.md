# Desktop 0.155.7 격리 설치 후보

2026-12-07. [IntelliJ IDEA 2026.3 Home View 관찰](idea-home-view-menu-observation-20261207.md)을 기준으로 빈 Java Home의 `View` 메뉴를 프로젝트·DB 작업 화면과 분리했다. 원본에서 확인한 상위 13개 항목과 `Appearance` 13개 항목을 순서대로 배치했다. `Appearance > Main Menu` 세 항목과 `Bidi Text Base Direction` 세 항목의 이름·순서도 반영했다. 이미 동작하는 표시 모드와 도구창·상태 표시줄 전환, `Recent Files`, `Quick Switch Scheme`은 기존 명령에 연결했다. 후속 동작을 확인하지 못했거나 의미가 다른 항목은 비활성으로 남겼다.

Workbench **406/406**, 키보드 기본값 **35/35**, 명령 등록 **3/3** 시험이 각각 통과했다. 확장 빌드와 VSIX 41파일의 내용·CRC 검사가 통과했고, VSIX SHA-256은 `eaa4f81ff4679b84ccbef4b8aa849f040162c3de07fd7a2dc63278fa7588cd95`다. 설치 파일 `RocketbrainDesktop-0.155.7-win32-x64-setup.exe` SHA-256은 `1e349b9d520107830fef149dc6bf66efbb0f90cdd3c3375758fb08da0eb59917`다. 별도 폴더에 설치한 Desktop 0.155.7·내장 확장 0.305.5의 Workbench SHA-256 `904b8970bef711d46cb58e6405aa8bba972b6443110430713a9423d20b738665`가 패키지와 일치했다. 일반 등록 설치는 바꾸지 않았다.

Craft Anything CLI로 실제 설치본의 Home `View`와 `Appearance`, `Appearance > Main Menu`, `Bidi Text Base Direction`을 직접 열어 항목 이름과 순서를 확인했다. `Recent Files`와 `Quick Switch Scheme`도 설치본 메뉴에서 눌렀고 `Escape`로 닫혔다. 입력·화면 원본은 비공개 `research/captures/paired/rb-01557-home-view-*`와 해당 Craft 기록에 보관한다.

메뉴 배치만 맞은 상태다. 설치본 `Recent Files`는 화면 상단의 작은 선택기이며, 원본의 중앙 두 열 팝업과 다르다. `Quick Switch Scheme`도 원본의 일곱 항목 중앙 팝업 대신 Code OSS 선택기를 연다. `Bidi` 세 항목과 `Main Menu`의 첫 조건부 햄버거 설정은 비활성이다. `Recent Locations`와 나머지 원본 명령의 후속 화면·동작도 연결되지 않은 항목이 있다. 원본·설치본의 창 크기와 언어가 달라 동일 조건 P0 화면 수락은 **0/322**를 유지한다. 216행 기능표는 **구현 178·부분 21·미구현 6·호스트 제공 11**이고 전체 제품 동등성 진행률은 산정하지 않는다. 공개 릴리스는 게시하지 않는다.
