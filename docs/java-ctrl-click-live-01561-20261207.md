# Java 정의 이동 설치본 검사

2026-12-07, Rocketbrain 0.156.1 격리 설치본에서 공개 Maven 샘플의 `App.java`를 열어 검사했다.

샘플에 기존 Eclipse 설정 파일이 있어 처음에는 `eclipse-review-required`가 표시됐다. File → Import Project… → Project from Existing Sources에서 Maven을 선택하고, Eclipse 메타데이터 백업을 승인한 뒤 가져오기를 계속했다. 이후 같은 파일의 `greet` 호출에 Ctrl을 누른 채 포인터를 올리자 `Greeter.greet(String)` 선언 미리보기가 나타났다. 같은 위치를 Ctrl+클릭하자 `Greeter.java`가 열리고 `greet` 선언의 4행 19열로 이동했다. 입력 기록은 호버 3/3, 클릭 4/4 이벤트 전달과 화면 전환을 확인한다.

이 결과는 **공개 Maven 샘플 한 건**의 설치본 동작 검증이다. GitHub Enterprise에서 복제한 대형 Gradle 프로젝트의 정의 이동과 원본 IntelliJ와의 동일 조건 쌍 비교는 아직 검증하지 않았다. P0 동일 조건 쌍 수락은 0/322로 유지한다. 원시 화면과 입력 기록은 Git에서 제외한 로컬 증거 폴더에 보관한다.
