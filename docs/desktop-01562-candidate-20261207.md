# Desktop 0.156.2 설치 후보 점검

2026-12-07. Code OSS 고정 아카이브와 내장 확장 0.305.10으로 Desktop 0.156.2를 만들고 새 폴더에 격리 설치했다. 설치 파일 SHA-256은 `85c8f3269aa566aa5dccaefdab740a8fffd4f3a29010f0f8dce6184e3a821e75`, VSIX는 `44c8242cc5cef67203c823a1c754ac8610d3caf7ce138affc3559bea3fcd1f0c`, 설치된 Workbench는 `9471473132d53763f7356f4777ad45d45ebc7f26a52850c7baf4b5f61cd59a27`이다. 설치 파일·Workbench·내장 확장 매니페스트를 패키지 영수증과 대조했다. VSIX 41개 파일의 CRC·내용 검사도 통과했다.

## 실제 화면과 입력

- 기존 Eclipse 설정 파일이 있는 공개 Maven 샘플을 새 시험 폴더에서 열고 신뢰했다. Java 상태 표시는 `eclipse-review-required`를 표시했다.
- 신뢰 설정 화면이 앞에 열린 상태에서 상태 표시를 처음 누르면 그 화면만 닫혔다. 화면이 닫힌 뒤 같은 상태 표시를 다시 누르자 파일 선택기나 Java Setup을 거치지 않고 `Project from Existing Sources`가 열렸다.
- `Cancel`은 가져오기를 중단했고, 기존 Eclipse 메타데이터 6개 파일의 SHA-256이 모두 그대로였다. 상태 표시에서 다시 열어 기본 선택인 Maven으로 `Create` → `Back Up Metadata and Import` → `Continue`를 진행했다.
- 가져온 `App.java`의 `greet` 호출에서 실제 Ctrl 호버는 `Greeter.greet(String)` 선언 미리보기를 표시했다. 이어 같은 위치의 Ctrl+클릭은 `Greeter.java`를 열어 선언 4행 19열로 이동했다. 호버 입력 3/3, 클릭 입력 4/4가 목표 창에 전달됐다.

관련 Workbench·키맵·Git 복제·Java 상태 시험은 **521/521 통과**했다. 원본 IntelliJ와 같은 화면 크기·프로필·프로젝트 상태에서 이 흐름을 쌍으로 대조하지 않았으므로 **P0 동일 조건 수락은 0/322**로 유지한다. [0.156.1의 Enterprise 가져오기](enterprise-clone-live-pair-20261207.md)에서 남은 대형 Gradle 프로젝트의 첫 정의 이동도 아직 검증하지 않았다. 이 패키지는 격리 설치 후보이며 공개 릴리즈가 아니다.

원시 화면·입력 기록과 시험 폴더의 경로는 Git에서 제외한 로컬 증거에 보관한다. 다음 검사는 원본 IntelliJ와 같은 조건의 상태 표시·가져오기·Ctrl+클릭 쌍 비교와, 필수 공통 모듈을 갖춘 대형 Gradle 프로젝트에서 동기화·오류·첫 정의 이동을 재검증하는 것이다.
