# Desktop 0.78.0 격리 설치 후보

이 후보는 Windows CI 경로 별칭 수정 후 다시 만든 [0.78.0 CI 수정 후보](desktop-0780-ci-fixed-candidate-20261204.md)로 대체됐다. 아래는 이전 후보의 검증 기록이다.

2026-12-04. 소스 커밋 `9aa80d03e8e8a82e6e56b7d1dcfc2bab84c5d6c8`에서 Desktop `0.78.0`과 확장 `0.229.0`을 묶었다. 고정 Code OSS 베이스 ZIP의 SHA-256은 잠금 파일과 같은 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`다. GitHub Release에는 게시하지 않았다.

| 산출물 | 경로와 SHA-256 |
| --- | --- |
| VSIX | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\rocketbrain-0.229.0.vsix` · `22baad36060e8260c82f307043c98bed4350a5bce81d355b25d1b14d181aa207` |
| 설치 파일 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\RocketbrainDesktop-0.78.0-win32-x64-setup.exe` · 218,711,907바이트 · `3870fe6fcebef8f4696c2952d97a45768b33f68e2b519555538df014500a9fcf` |
| 업데이트 메타데이터 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\RocketbrainDesktop-0.78.0-win32-x64-update.json` |
| 패키지 영수증 | `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\desktop-package-receipt.json` |

VSIX 41개 파일의 내용과 ZIP CRC가 소스 빌드와 일치했다. 영수증, 업데이트 메타데이터, 설치 파일의 해시와 버전을 대조했다. `D:\Rocketbrain-CodeOSS\qa-install-0780-candidate`에 `/RB_ISOLATED=1`로 조용히 설치했고 격리 표식과 실행 파일을 확인했다. 설치된 제품은 Desktop `0.78.0`, 내장 확장은 `0.229.0`이다. 설치된 내장 확장 manifest SHA-256은 `04f50c987e4746c442484532f97ba9e5adcea4be702d8783e8579c300fee0363`, 번들은 `1544f820a401395eb158ac930781a443b2ea64833987077355934e298d7d6658`, Workbench는 `e3f92305872272371be86552e18736288ce4a24fafde93396bcfa7f2aaa222f4`로 영수증·소스 빌드와 일치한다. 격리 설치 전후 시작 메뉴와 HKCU 제거 등록은 같았다.

Windows 잠금 중이므로 설치본 화면 입력이나 원본 IntelliJ·DataGrip과의 같은 화면 비교는 수행하지 않았다. 설치 후보는 개발 채널의 서명되지 않은 파일이다.

패키징 임시 폴더 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0780-source-candidate-20261204\desktop-staging-d474bc25b999479e9e37f1b6f73ed607`은 산출물과 QA 설치 검증 뒤에도 남아 있다. 부모 경로·reparse 여부·영수증 존재를 확인했으나 자동 승인 검토가 해당 폴더의 `Remove-Item -Recurse`를 변수 경로와 리터럴 경로 모두 **blocked by policy**로 거절했다. 삭제를 우회하지 않았고 VSIX·설치 파일·업데이트 메타데이터·영수증·QA 설치는 유지했다.
