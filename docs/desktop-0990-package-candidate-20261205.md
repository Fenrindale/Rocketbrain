# Desktop 0.99.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.250.0을 포함했다. VSIX 41개 파일의 내용과 ZIP CRC를 확인했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0990-source-20261205\rocketbrain-0.250.0.vsix` | `cb1970047878eaad61817c0b778cf42c8561a2e9384edaafe2a351093f2e6b88` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0990-source-20261205\RocketbrainDesktop-0.99.0-win32-x64-setup.exe` | `06c74c658f36c343676e37b65fb79fb502a21027ad974ceef29d9e2556c377db` |

설치 파일은 **218,798,284바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0990-source`에 격리 설치했다. 격리 마커와 실행 파일이 있으며 패키지의 Workbench SHA-256 `b7ac6dcfe2b5fd738d6cc078b2c46f26887a2ecf9fa12d71c065a3934b4bb1c8`는 설치본과 일치한다. 설치된 확장 bundle SHA-256 `0f3470fdf4b93cffa4b5e1176228a0d18bc5a52f5f92c188820a79f5a6d4a8cc`는 현재 소스 빌드와 일치하고 manifest 버전은 0.250.0이다. 격리 설치 절차는 등록 설치의 바로가기·제거 정보를 설치 전후 비교해 변화가 없음을 확인했다.

파일 무결성은 버튼·메뉴·키·마우스 동작의 증거가 아니다. 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 동일 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다. 공개 Release 업로드도 하지 않았다.
