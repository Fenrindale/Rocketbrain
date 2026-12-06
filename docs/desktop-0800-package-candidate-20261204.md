# Desktop 0.80.0 격리 설치 후보

2026-12-04 소스 커밋 `bfd680a7`에서 Desktop **0.80.0**, 내장 확장 **0.231.0**을 묶었다. 고정 Code OSS 기반 ZIP SHA-256은 잠금 파일과 같은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. 공개 GitHub Release에는 게시하지 않았다.

| 산출물 | 로컬 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0800-source-20261204\rocketbrain-0.231.0.vsix` | `ec72f52294668da6822705b880fd72a99dc388bda87e412fd349660c2d54e2a3` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0800-source-20261204\RocketbrainDesktop-0.80.0-win32-x64-setup.exe` | `b1822575a47bdf3eb4eac687d5af6b3ab1e055989348d12b7a3e58cacf73269f` |
| 업데이트 메타데이터 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0800-source-20261204\RocketbrainDesktop-0.80.0-win32-x64-update.json` | `cf1614812af069abc4134986cc0a99246516a1ad141a740c257292a841a6db85` |
| 패키지 영수증 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0800-source-20261204\desktop-package-receipt.json` | `0f7218a3f7e06ec67f293d63bc9b6134a1fc987acdc097bab2657d58c8e1edbf` |

`node scripts/package.js`는 VSIX 41개 파일의 내용과 ZIP CRC를 확인했다. 설치 파일은 218,716,250바이트이며 영수증과 업데이트 메타데이터에 기록된 SHA-256이 일치한다. `scripts/install-desktop-qa.ps1`로 `D:\Rocketbrain-CodeOSS\qa-install-0800-source`에 격리 설치했고 시작 메뉴·제거 등록이 설치 전후 같음을 확인했다. 격리 표식, 제품 메타데이터의 0.80.0, 내장 확장 ID·0.231.0, Workbench 해시 `863fd865cb878ba0e086bf1e5cf2d8ccb753abd57e8f541a8498d82ffe27ba64`, 확장 manifest 해시 `1543a41203680351c78377ffa635c7703b549e494bc2c7e569d9d7fd7d1a0314`, 설치된 확장 번들 해시 `aec834a4cb220ad1f1e8b0cae54ee8e7215849c82521c8c97780fdf359611b46`을 비교했다. 모두 영수증 또는 소스 빌드와 일치한다.

실행 파일 자체의 Windows PE 파일 버전·제품 버전 필드는 고정 VSCodium 기반의 `1.143.17232`로 남아 있다. 앱의 제품 메타데이터와 설치 파일 버전은 0.80.0이며, 이 PE 필드 차이는 별도 수정 대상이다. Windows 잠금 해제 통보 전이므로 원본 제품이나 이 설치본에서 마우스·키 입력을 하지 않았다. 동일 조건 화면 수락은 **0/322**, 공급자 연결 수락은 **0/357**이다.
