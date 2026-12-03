# 첫 실행 JetBrains 설정 가져오기: 소스 후보

## 원본 요구사항

IntelliJ IDEA 2026.3과 DataGrip 2026.3의 첫 실행은 다른 IDE를 선택하고, 가져올 항목을 고른 다음, 성공 확인을 거쳐 시작 화면으로 간다. 설치된 이전 IDE는 목록에 자동 표시되고 오래된 설치는 Other Options에서 찾는다. 두 제품은 첫 실행을 건너뛴 뒤 ZIP 내보내기를 수동으로 가져올 수도 있다. IntelliJ IDEA의 IDE 코드 스타일은 EditorConfig 형식으로 내보낼 수 있다.

- [IntelliJ IDEA 첫 실행](https://www.jetbrains.com/help/idea/run-for-the-first-time.html)
- [DataGrip 첫 실행](https://www.jetbrains.com/help/datagrip/run-for-the-first-time.html)
- [IDE 설정 내보내기와 가져오기](https://www.jetbrains.com/help/idea/sharing-your-ide-settings.html)
- [IDE 코드 스타일의 EditorConfig 내보내기](https://www.jetbrains.com/help/idea/configuring-code-style.html)

## 현재 구현 범위

첫 실행의 JetBrains IDEs 선택에서 사용자가 **직접 내보낸 EditorConfig 파일**을 명시적으로 선택할 수 있다. 파일을 선택하기 전이나 파일 선택을 취소한 뒤에는 프로필이 변하지 않는다. 미리보기에는 전역 `[*]`의 들여쓰기 방식·너비, 줄 끝, 마지막 줄바꿈, 뒤쪽 공백 제거 중 Rocketbrain 설정과 직접 대응하는 값만 표시한다. 사용자는 항목별로 제외하고 선택한 항목만 가져온다. 원본 파일 또는 Rocketbrain 대상 설정이 미리보기 뒤 바뀌면 적용을 거절한다. 적용 중 오류가 나면 이미 변경한 항목을 이전 값으로 복구한다. 가져오기 뒤 첫 실행 완료 값 저장이 실패하면 저장 재시도와 이번 세션 계속하기를 제공한다. 기존 완료 프로필은 다시 묻지 않는다.

EditorConfig의 언어별 구역, JetBrains ZIP과 설치된 설정 디렉터리의 자동 탐색, 테마·키맵·플러그인·계정·DB 데이터 소스, 전체 코드 스타일 변환은 **구현하지 않았다**. 따라서 이 경로는 JetBrains 이전 프로필 전체 가져오기 또는 원본 첫 실행 동등성으로 계산하지 않는다. `BOTH-WF-FIRST-RUN-001` 및 `P0-SCREEN-031/032`는 부분 구현 상태를 유지한다.

## 확인과 다음 관문

합성 EditorConfig만 사용해 파싱·취소·선택 적용·파일/설정 변경 감지·실패 복구와 첫 실행 화면 경로를 시험했다. Craft Anything CLI 0.6.1의 클린룸 모드 사용 가능 여부는 확인했다. Windows 잠금 해제 알림 전이므로 CLI로 실제 화면을 조작하거나 IntelliJ IDEA/DataGrip 내보내기 결과, 원본 화면, Rocketbrain 설치본 입력을 관찰하지 않았다. 실제 제품에서 내보낸 파일의 항목과 원본 선택 화면을 확인한 뒤 언어별 규칙 및 다른 항목을 매핑해야 한다. 화면 동일 조건 수락 **0/315**는 그대로다.
