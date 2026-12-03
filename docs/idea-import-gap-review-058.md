# IntelliJ 프로젝트 가져오기 재점검

2026-12-04. 이 기록은 [IntelliJ IDEA 2026.3의 공식 가져오기](https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html), [빌드 도구 가져오기 결과](https://www.jetbrains.com/help/idea/importing-process.html), [GitHub 계정 설정](https://www.jetbrains.com/help/idea/set-up-a-github-account.html), [첫 실행](https://www.jetbrains.com/help/idea/run-for-the-first-time.html)을 Rocketbrain 소스·요구사항 원장과 대조한 것이다. Windows 잠금 해제 알림 전이라 이번에는 원본이나 설치본 화면을 입력·촬영하지 않았다.

| 흐름 | 현재 소스 경로 | 남은 확인·구현 |
| --- | --- | --- |
| Home/Open 및 File > Open | 폴더 열기·모델 후보 선택과 외부 Maven·Gradle·Eclipse 인계가 있다. | 같은 프로젝트에 모델이 둘 이상일 때 원본의 선택 화면, 신뢰 결정, 선택 취소·재시작 결과를 설치본과 연속 비교한다. |
| GitHub Enterprise Clone | 서버 계정과 URL/Git 자격 증명 경로, Clone→Open 인계가 있다. | 계정 로그인과 직접 URL·SSH 복제를 구분해 인증→복제→신뢰→모델 동기화→Ctrl+클릭까지 실제 대형 프로젝트에서 관찰한다. 비밀과 클론은 공개 저장소에 넣지 않는다. |
| Project from Existing Sources의 외부 모델 | [현재 가져오기 소스](../src/java/project-import-vscode.js)는 Maven·Gradle·Eclipse를 JDT LS에 인계한다. | 원본 마법사 각 페이지의 위치·뒤로·취소와 복합 모델 선택 결과를 확인한다. 작은 표본의 JDT nature와 `src/main/java` 확인만으로 전체 가져오기 성공을 주장하지 않는다. |
| 일반 소스로 프로젝트 만들기 | 한 모듈, 기존 SDK, 제한된 로컬 JAR 경로가 있다. | 공식 마법사의 이름·위치·형식, 소스 루트, 라이브러리와 모듈의 Merge/Split, SDK 추가·선택, 프레임워크 선택과 출력 위치가 남았다. 원본 페이지 배치는 아직 직접 관찰하지 않았다. |
| 첫 실행 Import Settings | 사용자가 내보낸 EditorConfig 일부를 명시적으로 선택·적용한다. | 이전 IDE 탐색, 항목별 선택, 성공 확인, Home 전환 및 재시작 보존은 설치본과 원본을 같은 상태에서 대조한다. |

공식 문서에는 신뢰하지 않는 빌드 프로젝트의 제한된 미리보기와, 신뢰한 프로젝트에서 빌드 스크립트 실행·소스/테스트/리소스 루트·모듈 의존성·언어 수준·Gradle 소스셋 설정이 명시돼 있다. Rocketbrain의 현재 시험은 이 전체 결과를 증명하지 않는다. 기존 [외부 모델 JDT 시험](idea-external-model-import-jdt-056.md), [일반 소스 생성 범위](idea-existing-sources-creation-045.md), [첫 실행 범위](first-run-jetbrains-exported-style-056.md)를 각각 유지한다.

잠금 해제 후 첫 관찰 순서는 **원본 첫 실행 설정 선택 → Enterprise Clone/Open → 신뢰·모델 선택 → Java 선언 Ctrl+클릭**이다. 같은 테스트 프로젝트·입력으로 Rocketbrain 설치본을 검사하고, 화면의 시작 위치·활성 조건·취소·오류·성공·재시작을 별도로 기록한다. 현재 이 여정의 원본·설치본 동일 조건 수락은 0건이다.
