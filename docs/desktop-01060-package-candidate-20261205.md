# Desktop 0.106.0 격리 설치 후보

2026-12-05. 고정 Code OSS 1.143.1/VSCodium 1.143.17232 기반, 내장 확장 0.257.0. [소스 범위](desktop-01060-source-status-20261205.md)의 DataGrip Generate 메뉴·POJO 생성 경로를 포함한다. Java 표준 타입과 Windows 예약 파일명, SQL 파일 메뉴·키 입력 차이를 보정한 뒤 다시 만든 후보이다.

| 산출물 | 경로 | SHA-256 |
| --- | --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01060r2-source-20261205\rocketbrain-0.257.0.vsix` | `21e07a75e93b43b79b853bf23493b4904b23fbff8a59d3825935ccf10c4a6de4` |
| Windows 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-01060r2-source-20261205\RocketbrainDesktop-0.106.0-win32-x64-setup.exe` | `b5381ad878cb96d1ae183b4d5e265a894a8edd17fcf79205238be7ef3d2097db` |

설치 파일은 **218,852,903바이트**다. `D:\Rocketbrain-CodeOSS\qa-install-01060r2-source`에 격리 설치했다. 설치된 Workbench SHA-256 `583898d6ed3efeb0f327b462a3c50afa1769a221e015b98ec3a2432dcc7bfa2a`, 내장 확장 manifest `8bd59f7c7b30507c34dcea51c70113a511ab78cc987a6af63a8ceab780691bf7`, bundle `245fa295404798105503d2f77ddaa851ae27a27f0794906278af345dfc27fc73`을 확인했다. Workbench와 manifest는 패키지 영수증과, bundle은 VSIX 내부 `extension/dist/extension.js`와 일치했다. 등록 설치본은 **0.59.0**으로 유지됐다.

소유한 일회용 MySQL 8.4.13·MariaDB 11.4.8의 `INFORMATION_SCHEMA`에서 `audit_probe` 열 3개씩 읽어 각각 `AuditProbe.java`로 변환한 결과가 통과했다. 출력 폴더·파일 생성 화면 입력을 확인한 시험은 아니다. 별도 샘플 생성 파일은 관리 JDK 25의 `javac`로 컴파일했다.

해시·데이터 경로 검사는 실제 버튼·키·마우스 입력을 검증하지 않는다. 사용자의 잠금 해제 완료 알림 전 원본과 Rocketbrain 설치본에 새 입력을 보내지 않았다. 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선택 키맵 **0/400**이다. 공개 Release에는 업로드하지 않았다.
