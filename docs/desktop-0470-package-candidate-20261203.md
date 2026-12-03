# Desktop 0.47.0 설치 후보

0.47 통합 소스 `815768a4db5366164fd85ff0f5398fe778cfdb12`에서 Desktop `0.47.0`과 내장 확장 `0.200.0`을 빌드했다. 버전은 세 자리 숫자이며 개발 채널 설치 후보다. 공개 GitHub Release에는 게시하지 않았다.

고정 Code OSS ZIP `VSCodium-win32-x64-1.143.17232.zip`의 SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`로 패키지 잠금 파일과 일치했다. 원본 Workbench 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인한 뒤 0.47 소스를 패치했다. 패치 결과 `0678bef64af89662b90d1ef6a291a6d489530a603937600758d341958d18c363`는 원본 ZIP에서 별도로 추출해 재실행한 결과와 설치 후보 staging에서 일치했다.

내장 VSIX `rocketbrain-0.200.0.vsix`의 SHA-256은 `77876cdad361f3c749a707e0fecc3a7a30df82a7ac787ceab04679a8cc6853ee`다. 패키징 과정에서 41개 파일의 내용과 ZIP CRC를 확인했다. staging 안의 확장 버전은 `0.200.0`이며 변환된 Desktop manifest SHA-256은 `10339e5e0826a7e4664d8bb7a3f1d4adc83eb68ecebeed4a1aac74a060ddea88`이다.

Windows 설치 파일 `RocketbrainDesktop-0.47.0-win32-x64-setup.exe`는 218,570,797바이트이며 SHA-256은 `04c782eb87675e73876bb86d0fe7c40ed7814b4d254b2e1223aa926cfc4f26f7`이다. 설치 파일, 개발 채널 업데이트 JSON, 패키지 영수증의 버전·크기·해시가 일치했다. 관련 소스 시험 204건과 통합 소스 Windows CI 4개가 통과했다. 공개 소스 감사는 패키징 전 추적 파일 3,909개에서 실패 0건이었다.

검증 범위는 소스와 설치 후보 파일이다. Windows 잠금 해제 알림 전이라 설치·실행과 원본/설치본 입력 검사는 진행하지 않았다. 호스트 실행이 필요한 `test-vsix`도 같은 이유로 실행하지 못했다. 따라서 IntelliJ·DataGrip과 같은 조건의 화면·입력 동등성은 아직 확인되지 않았다.

패키징 후 출력 폴더의 staging에 3,069개 파일·719,414,958바이트가 남았다. 패치 재현용 번들도 보존했다. 과거 0.46 staging 삭제는 자동 승인 검토에서 `blocked by policy`로 거절됐으므로, 0.47 staging 삭제를 시도하거나 다른 방식으로 우회하지 않았다.
