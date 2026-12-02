# Desktop 0.36.0 격리 설치 검증 (2026-12-03)

확장 0.190.0 VSIX는 41개 파일의 내용과 ZIP CRC를 확인했다. 최종 VSIX SHA-256은 `4a372f3e7d30f65fe385dad918bac777f2bcbf3aec0890c35bc5c73b859a321f`다. 고정된 Code OSS 기반 ZIP 해시는 패키지 잠금 파일과 일치한다. 최종 Windows 설치 파일의 SHA-256은 `44f4afee657ec2367ff7ac99930c4850bc3af028e72266098d9b6143bf0d4166`이고, 패키지 영수증의 해시·버전과 일치한다.

새 격리 폴더에 조용히 설치한 종료 코드는 0이었다. 격리 설치 표시 파일이 생성됐고, 내장 확장 버전은 0.190.0이다. 설치된 `dist/extension.js`와 저장소 빌드 번들의 SHA-256은 모두 `378221fd4bbdd3a4e8d58e5a1a9b0eb47c9715082fc91155badcb3364a41fdce`다.

설치본을 호스트로 사용한 추출 VSIX 시험은 확장 활성화, SQL 작업자·WASM, 데모 콘솔·쿼리, SQL 완성, 쓰기 거부, 테이블 미리보기 6개 항목을 통과했다. 첫 설치 후보에서 Code OSS의 중복 Diagrams 하위 메뉴 경고를 발견해 메뉴 선언을 한 곳으로 합쳤다. 최종 설치본에서는 해당 경고가 0건이다. 일반 VS Code 실행은 독립 앱의 `treeViewActiveItem` 허용 설정이 없어 실패했으므로 설치본 시험으로 대신했다.

실제 최종 설치본의 격리 Maven 프로젝트에서 Java 엔진 준비, `greeter.greet`의 정의 공급자 응답, Ctrl+호버 링크·선언 미리보기, Ctrl+클릭 뒤 `Greeter.java` 탭 이동을 확인했다. 기본 편집기 입력 설정은 `multiCursorModifier=alt`였고 사용자 설정으로 수정하지 않았다. 이는 **이 합성 Maven 호출 한 곳**의 결과다. 사용자 대형 Gradle 프로젝트의 모든 호출과 인덱싱 중 클릭, 복수 정의, 원본 IntelliJ와 같은 위치·결과는 아직 확인하지 않았다.

같은 설치본의 새 격리 Maven 프로필에서 Ctrl+클릭 뒤 Ctrl+Alt+Left로 호출 파일로 돌아오고, 호출 위치에서 Ctrl+B로 다시 선언 파일을 여는 입력도 통과했다. `RB_CTRL_CLICK_VERIFY_BACK=1`을 준 [설치본 재현 하네스](../test/java-ctrl-click-installed.cjs)의 결과는 `research/captures/installed-0360-final/ctrl-click-68Pgv3/result.json`에 보존했다. 다른 프로젝트·복수 정의·인덱싱 중 동작을 대신하지 않는다.

같은 격리 설치본에서 단일 POM 프로젝트를 대상으로 신뢰 창의 실제 입력 세 갈래를 확인했다. `Don't Open`은 폴더와 Java 엔진을 열지 않았고, `Preview in Safe Mode`는 폴더를 제한 모드로 열되 Java 엔진을 시작하지 않았다. `Trust Project` 뒤에는 Windows 기본 `Review Java project import` 대화상자의 Continue·Open Java Setup·Cancel 버튼이 나타났다. 이 검토창에서 Cancel을 누르면 폴더는 열리지 않았다. Playwright CDP에는 Windows 기본 대화상자가 나타나지 않아 Win32 창·버튼 조회와 클릭을 함께 사용했다. 증거는 제외된 `research/captures/project-trust-installed/`의 세 모드 `assertions.json`과 [설치본 입력 하네스](../test/project-trust-installed.cjs)다. Continue 뒤 JDT 가져오기 완료와 원본 IntelliJ의 동일 입력 결과는 확인하지 않았다.

Craft Anything CLI 0.6.1 클린룸 캡처 `ev_12ff5d1cca4ee21f6105e90e7af452b35e72caa818af5c0a7a9bf564ca735320`은 최종 설치본의 새 프로필 Import Settings 첫 화면을 1195×801로 기록했다. PNG SHA-256은 `11609445b3217cd248ac8b5cc4907a9370adb7df529e0fdf509cfeb61b8a68ea`다. UIA는 창 수준 14개 노드였다. 이 캡처는 버튼 클릭이나 원본과 같은 입력 조건 비교가 아니다.

전체 오프라인 회귀는 3,069건 중 2,761건 통과, 실패 0건, 환경 조건 건너뜀 308건이다. 최종 패키지 직전 하위 메뉴 선언 수정은 Explorer 집중 테스트 15건과 최종 설치본 호스트 시험으로 추가 확인했다. MySQL 8.4.13·MariaDB 11.4.8의 그리드 제출·커밋 백엔드 시험은 각각 통과했으며, 설치본 그리드 버튼 시험과 구분한다.

이번 릴리스 후보의 원본·Rocketbrain 동일 조건 메뉴·키·팝업 완주 관문은 0건이다. GitHub Releases에는 게시하지 않았다.
