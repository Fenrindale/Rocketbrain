# Clone 이후 창 위치와 DataGrip Attach 소스 연결

2026-12-05. 기준: [IntelliJ IDEA 2026.3 프로젝트 열기](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html), [DataGrip 2026.3 프로젝트 열기](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html), 가져오기 원장 `IMP-017`, `IMP-022`. 두 공식 문서는 두 번째 이후 프로젝트의 `Open project in` 설정을 `Ask`, `New window`, `Current window`로 구분한다. DataGrip은 기존 프로젝트에 디렉터리를 붙이는 `Attach` 경로도 설명한다. 기존 Rocketbrain Clone 후속 화면은 이 설정에 관계없이 창 선택을 다시 물었고 DataGrip에서는 Attach 버튼이 없었다.

중앙 Clone에서 복제 성공과 열기 동의, 프로젝트 신뢰 확인을 거친 뒤 두 모드의 `Open project in` 설정을 읽도록 연결했다. `Ask`는 창 선택을 유지하고, `New window`와 `Current window`는 선택한 위치로 바로 연다. 프로젝트가 없는 빈 창에서는 현재 창을 사용한다. DataGrip의 `Ask` 창 선택에는 `Attach`를 추가했다. 이 선택은 이미 검증한 복제 디렉터리를 현재 프로젝트의 Files에 붙이고 새 창이나 Java 가져오기를 시작하지 않는다. 첨부하지 않고 종료하는 기존 `No`/`Don't Open` 선택도 유지한다.

DataGrip 기본 프로젝트는 작업공간 폴더 수가 0이어도 Files에 디렉터리를 붙일 수 있다. Clone 후속 화면은 변경 없는 프로젝트 종류 조회로 이를 확인한 뒤 `Attach`·`This Window`·`New Window`를 표시한다. 종류를 확인하는 동안 폴더는 열거나 붙이지 않는다. 기본 프로젝트가 없는 빈 창에서는 현재 창 열기로 진행한다.

검사: Clone·DataGrip 프로젝트 명령 단위 시험 **71/71**, 데스크톱 화면 합성 시험 **301/301**, 확장 빌드, `git diff --check` 통과. 새 시험은 두 모드의 창 정책, DataGrip Attach 버튼과 명령 전달, 검증한 복제 디렉터리의 선택창 없는 첨부, 기본 프로젝트와 빈 창의 구분, 잘못된 배치 요청 거절을 다룬다.

이번 결과는 **소스와 합성 화면의 연결**이다. 원본 IDEA/DataGrip과 Rocketbrain 설치본의 같은 입력·팝업·결과는 Windows 잠금 해제 통보 뒤 대조해야 한다. 사용자가 겪은 GitHub Enterprise 인증 또는 가져오기 실패의 첫 지점을 이 변경으로 특정하거나 해결로 판정하지 않는다.
