# Desktop 0.91.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반에 Rocketbrain 확장 0.242.0을 포함했다. VSIX 41개 파일의 내용·ZIP CRC와 설치 파일의 크기·SHA-256을 포장 영수증과 대조했다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0910-source-20261205\rocketbrain-0.242.0.vsix` | `7acd8a85165496688cf4d38eb94ff94517dee76c11693d84b30b7dcddbd3020e` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0910-source-20261205\RocketbrainDesktop-0.91.0-win32-x64-setup.exe` | `bc0aaed909bd0489744d9494b3696ee632365b6b0536a4b0bd3b5b72ba403636` |

설치 파일은 **218,758,415바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-0910-source`에 격리 설치했고 `.rocketbrain-isolated` 표식이 있다. 설치 전후 Windows 등록 설치 정보는 0.59.0으로 동일하다. 설치본 Workbench SHA-256 `30e0715d03049cc4f220c153a2591f664e09ae87f57a5e035b0a3e359bd15cd7`, 내장 확장 manifest SHA-256 `6cddf4af074858d18b255cc6b7376eb7cdff6d6d5a2702236bd43a1f57e5e0da`는 포장 영수증과 같다. 설치본 확장 bundle SHA-256 `280ed23b2dcae8eb57589a11f5b03045e2b695cbfa7b72bb53686b66950f16e3`는 소스 빌드와 같다.

파일 무결성은 버튼·키·마우스 동작의 증거가 아니다. 사용자 잠금 해제 알림 전 원본과 설치본에 새 입력을 보내지 않았다. 같은 조건 수락은 화면 **0/322**, 공급자 연결 **0/357**, 선택 키맵 **0/400**이다.
