# Desktop 0.162.0 설치 후보

2026-12-08 기준. 이 후보는 이름 붙인 Java·Database 배치와 Project·Run·Database Explorer의 보기 방식, 분리 창 상태 및 위치 복원을 담은 `codex/source-layout-162`의 `e36c739952dcfe2fdc1874d70a76667229e6a699`을 포함한다.

| 항목 | 확인 결과 |
| --- | --- |
| 고정 기반 ZIP | VSCodium 1.143.17232, SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d` |
| 내장 확장 | `rocketbrain-0.305.21.vsix`, 41개 파일·ZIP CRC·빌드 원본 일치, SHA-256 `69943b890c19fb67a3c2212e955d7bd805d90e99d9eee2b1358418dfc428f9c9` |
| 패치된 Workbench | SHA-256 `f9bbcc7a79c70fd35dd6521bed2d9337aee58ab64b396cf67b7e88842f7f73fc` |
| 설치 파일 | `RocketbrainDesktop-0.162.0-win32-x64-setup.exe`, 219,145,949바이트, SHA-256 `9c68df6a5a2fdb3a8e369e82dcf072f7cf0a14e8a9b4e3c1a1ccb448e2333190` |
| 업데이트 JSON | `RocketbrainDesktop-0.162.0-win32-x64-update.json`, SHA-256 `4ffab239cc3ebbd9c0022f4ec036dda4e3d900dbc0d5fa9608d85785c7a99ea2` |

후보 산출물은 `D:\Workspace\Rocketbrain-candidates-162\package-r1`에 있다. 설치 파일·영수증·업데이트 JSON에 기록된 설치 파일 해시가 일치한다. 임시 staging 폴더는 정리됐다. Craft Anything CLI로 새 VSIX의 41개 엔트리를 확인했다.

소스의 배치 화면 테스트 419개는 통과했다. 이 후보의 실제 설치본 입력과 원본 IntelliJ·DataGrip의 동일 입력 대조는 아직 완료되지 않았다. 정식 릴리스와 태그는 설치본 수락 후 결정한다.
