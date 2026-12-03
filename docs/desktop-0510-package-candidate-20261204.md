# Desktop 0.51.0 설치 후보

2026-12-04. [0.51 통합 소스](https://github.com/Fenrindale/Rocketbrain/pull/22) 커밋 `db6236bb97b6cb6e84b16374bb0cd63d9840da71`에서 Desktop `0.51.0`과 내장 확장 `0.204.0`을 별도 작업 사본으로 패키징했다. 개발 채널 후보이며 아직 설치하거나 GitHub Release에 게시하지 않았다. 설치 파일은 `unsigned-development`다.

고정 Code OSS 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`에 대응하는 VSCodium ZIP의 SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`를 확인했다. 원본 Workbench 번들 해시 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`를 확인한 뒤 0.51 작업창을 패치했다. 결과 번들 SHA-256 `09c60b082daf3024ee258984fbb119a7aebe345dea270e750a900f20daa88600`는 staging 파일·제품 체크섬·패키지 영수증과 일치하고 `node --check`를 통과했다. 번들에는 Create Test 대화창, DataGrip Clone 후속 명령과 Directory Mappings 문자열이 있고 내장 확장 런타임에도 대응 명령이 있다.

VSIX `rocketbrain-0.204.0.vsix`는 41개 파일의 내용과 ZIP CRC 검사를 통과했다. SHA-256은 `b8403bdd25df191f1602c8608c17b422aadec7d5ea5270376c2396caff85605e`다. 내장 확장 런타임 바이트는 이 VSIX에서 만든 런타임과 일치한다. 내장 매니페스트 SHA-256은 `180ccb98c3c932372cd8d7fdbd39bea489e1621fc98113c767169dd73bc3e01c`다.

설치 파일 `D:\Rocketbrain-CodeOSS\artifacts\desktop-0510-source-candidate-20261204\RocketbrainDesktop-0.51.0-win32-x64-setup.exe`는 218,587,388바이트이며 SHA-256은 `a96b07d766ae97f7a84c7f9d42ce5f4890b185543de5e09a302d52bc36aae027`이다. 실제 파일·업데이트 JSON·패키지 영수증에서 버전, 크기, 해시를 각각 대조했다. 새 출력 폴더의 staging은 보존했다.

Create Test, DataGrip Clone/Attach, 화면 감사의 소스 시험과 확장 빌드·VSIX 패키징, 요구사항 검사를 통과했다. 원본 IntelliJ·DataGrip과 Rocketbrain 설치본의 같은 조건 클릭·키 입력은 이번 후보에서 수행하지 않았다. 기존 사용자의 모든 Java Ctrl+클릭 실패 원인도 아직 확정되지 않았다. 설치본 동일 조건 완료는 P0 화면 **0/315**, DB 공급자 연결 **0/357**이다. 잠금 해제 알림 뒤 [원본·설치본 대조 계획](desktop-048-paired-qa-plan-20261203.md)에 따라 같은 프로젝트에서 Ctrl+클릭부터 재현하고, 0.51 Create Test와 DataGrip Clone→새 프로젝트 또는 Attach→Git 매핑을 직접 비교한다.
