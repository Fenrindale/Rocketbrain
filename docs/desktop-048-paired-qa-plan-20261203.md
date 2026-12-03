# Desktop 0.48 원본·설치본 입력 대조

Windows 잠금 해제 알림 뒤 IntelliJ IDEA/DataGrip 2026.3과 Rocketbrain 0.48 설치 후보를 같은 화면 크기, 프로젝트와 DB 상태로 연다. 원본 관찰은 Craft Anything CLI의 `--clean-room` 채널만 사용한다. 비공개 서버 주소·토큰·소스·원시 화면은 공개 저장소 밖에 둔다. 0.48 설치 파일과 내장 확장의 해시·프로필·실행 시각을 먼저 기록한다.

| 대상 | 실제 입력 | 판정에 필요한 결과 |
| --- | --- | --- |
| Java Ctrl+클릭 | Enterprise에서 가져온 Java 프로젝트의 같은 파일·다른 모듈·JDK 메서드에서 Ctrl+호버·클릭, Ctrl+B, 뒤로 가기. 프로젝트 준비 전과 180초가 지난 뒤의 클릭도 각각 한 번만 한다. | 사용자 세션과 격리 프로필을 분리한다. 활성 편집기 언어/URI·모드·신뢰·JDT 준비, 링크·미리보기, `definition request`/`jdt-request`/`jdt-result`, 선언 탭과 복귀가 한 세션에서 이어져야 한다. 응답만 있거나 다른 프로필에서만 성공하면 사용자의 전역 실패 해결로 세지 않는다. |
| Java 코드 완성 | 같은 Java 커서에서 Ctrl+Space를 세 번 누르고 Ctrl+Alt+Space도 시험한다. 후보를 위아래로 선택하고 Ctrl+Q·Enter·Tab·Esc를 누른다. | 원본과 설치본의 팝업 위치·초점·후보 누적·문서 표시·삽입 문자열·import 편집·취소 후 소스 상태를 비교한다. 소스의 CompletionItemProvider 등록과 실제 팝업 입력은 별개로 판정한다. |
| Enterprise Clone | 원본과 Rocketbrain에서 Home/메뉴 Clone, Enterprise 계정 로그인·서버 전환·저장소 검색, 직접 HTTPS URL, Cancel·오류·재시도, 복제→Open→Trust→Gradle/Maven 모델→Java 탐색을 진행한다. | 늦은 이전 서버 응답이 새 화면에 나타나지 않고, 서버를 바꾸면 이전 토큰·저장소 선택이 남지 않아야 한다. 계정 API와 Git URL 경로를 구분하고 파일·모듈·소스 루트·정의 이동까지 확인한다. |
| Main menu 배치 | Settings > Appearance의 Hide under Hamburger Button, Merge with Main Toolbar, Show above Main Toolbar를 원본과 설치본에서 각각 Apply·Cancel·OK 후 재시작한다. File·View·Code·Refactor·Build·Tools 메뉴를 열고 명령 하나를 실행한다. | 메뉴·프로젝트/실행 툴바·창 버튼의 상대 위치, 하위 팝업의 시작 위치와 초점, 설정 적용 전후·재시작 보존을 비교한다. Hide의 원본 적용 결과는 현재 미관찰이므로 먼저 원본에서 확인한다. |
| View와 새 P0 화면 | 첫 실행, DataGrip 프로젝트·Clone/Attach, Run Anything, 양쪽 Find/Replace의 [일곱 관문 계약](p0-screen-contracts-round7-20261203.md)을 화면별로 입력한다. | 진입점·활성 조건·팝업/배치·입력/취소·오류·성공·재시작을 원본, Rocketbrain, 같은 조건 비교 채널에 별도로 기록한다. 한 단축키 또는 메뉴가 열리는 것만으로 전체 화면 완료로 세지 않는다. |
| 남은 P0 화면 | 테스트 생성·Diff·IDE 복구·Services·업데이트·VCS 매핑·최근 프로젝트·외부 파일 충돌의 [추가 계약](p0-screen-contracts-round8-20261203.md)을 화면별로 입력한다. | 8개 계약의 소스 상태는 현재 미평가다. 원본 팝업과 설치본 진입·취소·오류·성공·재시작을 확인하기 전까지 해당 관문을 완료로 세지 않는다. |

설치본 관문은 [관찰 오버레이](requirements-observations-20261202.json)의 `referenceInstalled`, `rocketbrainInstalled`, `pairedSameConditions`에 각각 증거 버전·fixture ID·기록 경로를 채운 경우에만 올린다. 현재 선택 화면의 완료 관문은 **0/315**, DB 공급자 연결은 **0/357**이다. 이 문서는 검사 순서이며 실행 결과가 아니다.
