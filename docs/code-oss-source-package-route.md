# Code OSS 소스 빌드 패키징 경로

현재 배포 경로는 고정된 VSCodium 1.143.17232 ZIP에 Rocketbrain Workbench를 패치한다. `scripts/package-desktop.ps1`의 기본 `-BaseArchive` 경로는 그대로다. 별도 `-SourceBuildPath` 경로는 고정 Code OSS 1.143.1 커밋에서 소스 패치를 적용해 **이미 완성한** `VSCode-win32-x64` 산출물만 받는다. [Windows Actions 실행 #48008976319](https://github.com/Fenrindale/Rocketbrain/actions/runs/48008976319)에서 소스 컴파일, 출처 검증, Inno 설치 파일 생성과 업로드가 통과했다. 이 실행의 0.161.0 설치 파일 SHA-256은 `9757a32af0469ea4f8d42b6670eed7b60902f3f1041cb3089694712db97003bb`이며, 실제 파일·영수증·업데이트 JSON이 일치했다. 설치 실행과 UI 검사는 이 경로에서 수행하지 않았다.

소스 경로의 입력 조건:

1. 별도 Code OSS 체크아웃의 `HEAD`가 `desktop/windows-x64.json`의 `source.codeOssCommit`과 같다.
2. Code OSS가 요구하는 Node 버전과 빌드 도구를 준비하고 체크아웃에서 `npm ci`를 실행한다.
3. Rocketbrain 저장소에서 `node scripts/source-patch-manifest.cjs --apply <체크아웃>`을 실행한다. 이 명령은 깨끗한 고정 커밋에서만 패치하고, 수정된 35개 소스 파일의 경로와 해시를 기록한다. 예상 밖 변경이나 신규 파일은 차단한다. Code OSS 1.143.1의 로컬 패키징에서 내장 Copilot SDK가 빠져 실패하는 경로만 비활성화하며 다른 내장 확장은 유지한다.
4. Code OSS 체크아웃에서 `npm run gulp -- vscode-win32-x64`를 실행한다. 산출물은 체크아웃의 상위 폴더에 생기는 `VSCode-win32-x64`다.
5. `scripts/attest-source-build.ps1 -SourceCheckoutPath <체크아웃> -SourceBuildPath <산출물>`을 실행한다. 이 명령은 기록된 소스 변경 전체, Rocketbrain 모듈 9개와 CSS, 산출물 Workbench, 실행 파일과 런처를 검사하고 산출물 루트에 증빙 파일을 만든다.
6. 기존 VSIX와 Inno Setup 컴파일러를 준비한 뒤 `scripts/package-desktop.ps1 -SourceCheckoutPath <체크아웃> -SourceBuildPath <산출물> -ExtensionVsix <VSIX> -Compiler <ISCC.exe> -OutputDirectory <새 폴더>`를 실행한다. 패키징은 체크아웃 상태와 증빙 파일의 해시를 다시 확인한다.

소스 경로에서는 컴파일된 Workbench 번들 패치를 재실행하지 않는다. 이 경로의 설치 파일 영수증과 내장 제품 정보에만 `baseKind: code-oss-source-build`와 소스 산출물 해시를 기록한다. 기존 ZIP 경로의 제품 정보와 영수증 필드 구성은 유지한다. 산출물이 없거나 해시가 맞지 않으면 소스 경로는 실패하며 기존 ZIP으로 조용히 전환하지 않는다.
