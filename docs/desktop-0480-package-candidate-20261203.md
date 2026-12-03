# Desktop 0.48.0 설치 후보

2026-12-03. 0.48 통합 소스 `2153cfdf78774aca7c04ae4d304ad5c9981cbba3`에서 Desktop `0.48.0`과 내장 확장 `0.201.0`을 패키징했다. 버전은 세 자리 숫자이며 공개 GitHub Release에는 게시하지 않았다. 현재 공개 릴리스는 `desktop-v0.42.0`이다.

고정 Code OSS 배포 ZIP `VSCodium-win32-x64-1.143.17232.zip`의 SHA-256은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 원본 Workbench 번들 SHA-256 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인한 뒤 소스 패치를 적용했다. 패치된 번들 SHA-256은 `5aed694ab111d9a63d0e0cbb80b2ad2fae66c4ca74f13fd12ab968ee1c87f590`이며 staging의 실제 파일과 영수증에 일치한다.

내장 VSIX `rocketbrain-0.201.0.vsix`는 41개 파일의 원본 내용과 ZIP CRC 검사를 통과했고 SHA-256은 `66995c079b84433a2ea4e47fa5aee69f41b93ac59f71a2d9d836d255c5026567`이다. Windows 설치 파일 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0480-source-candidate-20261203\RocketbrainDesktop-0.48.0-win32-x64-setup.exe`는 218,573,388바이트이며 SHA-256은 `5bb9ef7d22039553920708be73364be7a02463d50ff083aadb46b5f0c4148911`이다. 설치 파일·개발 채널 업데이트 JSON·패키지 영수증의 버전, 크기, 해시가 서로 일치했다. 코드 서명이 없는 개발 채널 후보로 표시된다.

`node scripts/publication-audit.js --tracked`는 3,916개 추적 파일에서 실패 0건, 요구사항 검사는 216개 기준 주제·181개 작업 흐름·45개 선택 P0 화면과 51개 DB 공급자 연결 계약을 통과했다. 관련 소스 시험 189건은 186건 통과·실패 0건·외부 런타임 조건부 3건 건너뜀이었고, 확장 빌드와 VSIX 패키징도 통과했다. 로컬 pnpm 11의 기본 설치는 승인되지 않은 종속 패키지 빌드 스크립트 3개를 감지해 종료 코드 1을 반환했다. 해당 스크립트를 승인하지 않고 `--frozen-lockfile --offline --ignore-scripts`로 잠긴 의존성을 사용했으며 이후 빌드·패키징이 통과했다.

패키징 후 staging에는 3,069개 파일·719,438,187바이트가 남았다. 앞선 staging 정리가 자동 승인 검토에서 `blocked by policy`로 거부돼 이 폴더의 삭제를 시도하지 않았다. Windows 잠금 해제 알림 전이라 설치·앱 입력과 원본 IntelliJ/DataGrip의 같은 조건 화면 대조는 진행하지 않았다. 설치본 P0 화면 관문은 **0/315**, DB 공급자 연결 관문은 **0/357**이다. [설치본 대조 순서](desktop-048-paired-qa-plan-20261203.md)를 수행하기 전에는 UI·키맵·기능 동등성으로 판정하지 않는다.
