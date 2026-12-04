# Java 선언 이동 입력 경로 점검

2026-12-05. 원본 IntelliJ와 Rocketbrain에 새 입력을 넣지 않고, 고정된 Code OSS 소스, Rocketbrain 소스, 현재 0.84.0 격리 설치 후보의 번들을 읽었다. 이 점검만으로 사용자가 겪은 모든 Ctrl+클릭 실패의 원인을 확정할 수 없다. Windows에 등록된 Rocketbrain 설치본은 **0.59.0**이고 0.84.0은 별도 격리 설치 후보이므로, 사용자가 어느 실행 파일에 입력했는지도 아직 구분해야 한다.

| 단계 | 현재 연결 | 입력 대조에서 구분할 신호 |
| --- | --- | --- |
| 편집기 제스처 | 고정 Code OSS의 `ClickLinkGesture`는 같은 텍스트 행에서 Ctrl+마우스 내림·올림을 감지한다. Rocketbrain 패치는 Java에서는 `editor.multiCursorModifier`가 `ctrlCmd`여도 Ctrl을 정의 이동 키로 선택하고, SQL에서는 원래 설정을 따른다. 격리 설치 번들에 해당 패치와 모델·언어 변경 시 갱신 코드가 있는 것을 읽기 전용으로 확인했다. | Ctrl을 누른 호버 밑줄·선언 미리보기, 포인터 위치와 마우스 내림·올림, Java 언어 모드. |
| 정의 제공자 진입 | Code OSS는 편집기 모델에 등록된 정의 제공자가 있어야 클릭을 전달한다. Rocketbrain은 `file`·`jdt` Java 문서용 시작 제공자를 확장 활성화 때 등록한다. 제공자가 없으면 클릭이 조용히 끝날 수 있다. | Java 로그의 `definition request` 유무. 이 줄이 없다면 렌더러 입력·언어 인식·확장 활성화·제공자 등록 순서부터 확인한다. |
| 엔진과 프로젝트 | 시작 제공자는 Java 모드, 작업공간 신뢰, Java 활성화, JDK/JDT 경로를 검사한다. 시작 뒤 서비스 준비를 최대 3분 기다리며, JDT는 가져온 프로젝트 모델의 소스 루트에서 선언을 찾는다. 실패 단계는 Java 상태 또는 로그에 기록한다. | `definition unavailable`, `startup-incomplete`, `jdt-request`, `jdt-empty`, `jdt-indexing-timeout`, `jdt-result`를 분리한다. 실제 Enterprise 프로젝트의 전체 JDT 가져오기는 아직 성공 검증이 없다. |
| Ctrl+B | 두 기본 바인딩의 조건이 겹칠 수 있다. Java·SQL에서는 `rocketbrain.goToDeclarationOrUsages`가 정의 제공자 결과를 읽고 선언으로 이동한다. 우선순위와 팝업 결과는 실제 설치본 입력으로 확인해야 한다. | 같은 메서드에서 Ctrl+클릭과 Ctrl+B를 각각 실행하고 활성 탭·줄·캐럿·오류 팝업을 비교한다. |

고정 Code OSS 제스처 소스에 제품 패치를 적용한 이벤트 회귀에서 Java의 Ctrl+클릭, SQL의 설정된 Alt+클릭, 모델·언어·다중 커서 설정 변경 뒤의 Java Ctrl+클릭이 **1/1 통과**했다. 테스트용 Code OSS 소스 사본은 MIT 헤더를 유지한다. 이 시험은 입력 이벤트 배선만 확인하며, 설치본의 실제 포인터·키, 확장 활성화, JDT 응답, IntelliJ의 선언 미리보기·탭 이동을 입증하지 않는다.

잠금 해제 통지 후 같은 작은 Java 프로젝트에서 원본과 0.84 설치 후보를 차례로 열고 `Ctrl` 호버 → Ctrl+클릭 → Ctrl+B → 뒤로 가기를 재생해야 한다. Java 로그 단계와 화면 결과를 함께 저장해야 0/322 화면 계약 중 선언 이동 관문을 올릴 수 있다.
