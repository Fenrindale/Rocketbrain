# Desktop 0.46.0 설치 후보

0.46 통합 소스 `5e6440c4003cb8edd28ff955f56b5ffeec2de083`에서 Desktop `0.46.0`과 내장 확장 `0.199.0`을 빌드했다. 버전은 모두 세 자리 숫자이며 개발 채널 설치 후보다. 공개 GitHub Release에는 게시하지 않았다.

고정 Code OSS ZIP `VSCodium-win32-x64-1.143.17232.zip`의 SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 원본 Workbench 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인한 뒤 0.46 패치를 적용했다. 패치 결과 `46191c4183ded203e2ea937d7a9f9762b933f4091771129825e4f1df26dbc84d`는 별도 추출한 같은 원본 번들에 같은 소스로 반복 적용했을 때와 설치 후보 staging 안에서 일치했다. 앞선 0.45 패치 결과와 값이 다른 것은 0.46 Workbench 등록 코드가 바뀌었기 때문이다.

내장 VSIX `rocketbrain-0.199.0.vsix`의 SHA-256은 `3079599bab0de96c170018fa0412e38a56d9890008a1426422284e8df4c5d5a5`다. 41개 파일의 내용과 ZIP CRC를 패키징 단계에서 확인했다. staging 안의 확장 `package.json`도 `0.199.0`이다. Desktop manifest SHA-256은 `bead1ab28d3f83ddc9a05852646ef7a52b0761b07681ac233fd9d22ef1104c80`이다.

Windows 설치 파일 `RocketbrainDesktop-0.46.0-win32-x64-setup.exe`는 218,562,054바이트이며 SHA-256은 `6dae1589036b40c52d59d1ea32700a0f79ad438c7e52d22e08d1d2eefd741894`다. 설치 파일, 업데이트 JSON, 패키지 영수증의 버전·크기·해시가 일치한다. 관련 소스 시험 163건, 참조 census, 요구사항 census가 통과했다. 공개 소스 감사는 3,899개 파일에서 실패 0건을 기록했다.

이 검증은 소스 및 설치 후보 파일에 한정된다. 사용자가 Windows 잠금 해제를 알리기 전에는 설치·실행과 원본/설치본 직접 입력을 하지 않았다. 따라서 IntelliJ·DataGrip과 같은 조건의 화면·입력 동등성은 검증되지 않았다.

패키징 후 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0460-source-candidate-20261203\desktop-staging-cd4523358f934d3199f3751eb4ccace0`에 검증용 3,069개 파일·719,341,480바이트가 남았다. 같은 출력 폴더의 `patch-replay`에는 재현 확인용 패치 번들 21,728,448바이트가 남았다. staging 삭제 시도는 자동 승인 검토에서 `blocked by policy`로 거절됐으며 다른 방식으로 우회하지 않았다.
