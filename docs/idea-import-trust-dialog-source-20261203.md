# IntelliJ 프로젝트 신뢰 단계 소스 대조 (2026-12-03)

원본 화면 근거는 [프로젝트 신뢰 대화창 관찰](idea-import-trust-dialog-observation-20261203.md)과 [CLI 키 입력 관찰](idea-trust-cli-input-observation-20261203.md)이다. 단일 Maven POM을 연 경우 원본은 모델 선택 없이 신뢰 질문을 먼저 표시했다. 키보드 Escape·기본 Enter·Tab 후 Enter의 결과를 일회용 프로젝트에서 확인했다. 내부 버튼의 직접 클릭 결과와 Home Open 진입은 아직 미확인이다.

Rocketbrain Open/Import는 단일 모델을 판별한 뒤 신뢰 대화창을 먼저 연다. 프로젝트 이름을 넣은 제목, 위험 안내, 상위 폴더 전체 신뢰 선택, 도움말, Trust Project·Preview in Safe Mode·Don't Open 순서를 중앙 창에 배치했다. Trust Project와 Safe Mode는 Code OSS의 유효 신뢰 상태를 확인한 뒤에만 다음 단계로 간다. 취소는 폴더 열기와 Java 가져오기를 시작하지 않는다. Safe Mode는 제한 모드로 폴더만 열고 Java 엔진·가져오기 연속 상태를 만들지 않는다. 별도 확장으로 실행해 Desktop 대화창 명령이 없는 경우에는 기존 VS Code 신뢰 흐름을 유지한다.

Microsoft Defender 제외 설정은 실제 운영체제 변경이 구현되지 않아 해당 줄을 비활성화하고 불가 상태를 표시했다. 원본의 기본 체크 상태·실행 결과와 동등하다고 표시하지 않는다. 단일 모델 뒤의 기존 Java 가져오기 검토 경고와 현재/새 창 선택은 여전히 Rocketbrain 고유 단계이며, 원본의 정확한 후속 순서는 미관찰이다. Clone/New의 기존 신뢰 화면은 이번 변경 범위에 포함되지 않았다.

검증: desktop-workbench와 java-project-import-vscode 소스 테스트 98개가 통과했다. 단일 Maven 경로에서 신뢰 선택이 가져오기 검토보다 먼저 열리는 순서, 취소와 Safe Mode의 Java 실행 차단, 상위 폴더 신뢰, 유효 신뢰 확인, 다른 경로 응답 거부를 검사했다. 빌드도 통과했다. 설치된 Rocketbrain과 원본 IntelliJ에서 같은 프로젝트를 열어 버튼을 누른 대조는 0건이다.

최종 0.36.0 격리 설치본에서도 신뢰 창의 Don't Open·Preview in Safe Mode·Trust Project 입력을 각각 눌렀다. 취소는 폴더·Java 엔진을 열지 않았고 Safe Mode는 제한 모드 폴더만 열었다. Trust Project 뒤 Windows 기본 Java 가져오기 검토창이 열렸으며 Cancel을 눌러 폴더가 열리지 않는 것을 확인했다. [설치본 검사](desktop-0360-package-verification-20261203.md)의 세 모드 기록은 Rocketbrain 단독 입력 증거다. 원본은 명령줄 진입·키 입력, Rocketbrain은 확장 명령 진입·버튼 클릭이므로 같은 조건 대조가 아니다. Continue 이후 완전한 가져오기도 미확인이다.
