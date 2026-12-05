# Java Ctrl+클릭 입력 진단

2026-12-06. 등록된 Rocketbrain은 Desktop 0.59.0 / 확장 0.210.0이고 격리 후보는 Desktop 0.124.0 / 확장 0.275.0이다. 등록본의 Java 전용 Windows 제스처 패치 부재는 확인되지만, 전역 `editor.multiCursorModifier` 재정의가 없어 보고된 **모든** 클릭 실패의 원인이라고 단정할 수 없다. 등록 프로필의 마지막 Java 로그는 12월 2일이고 정의 단계 기록은 11개 로그에서 0건이다. 사용자 입력이 있었는지와 연결되지 않는다.

설치본 시험의 일반 모드는 정의 제공자가 준비될 때까지 직접 정의 요청을 반복한다. 따라서 일반 모드의 `definition request` 로그를 이후 Ctrl+클릭의 증거로 해석할 수 없다. `RB_CTRL_CLICK_DIAGNOSTIC=1`은 그 반복 요청을 끄고, **Ctrl 호버 → 클릭 → 직접 정의 제공자 요청**을 순서대로 기록한다. `diagnostic.json`의 세 단계 로그와 활성 편집기, 언어, 유효 제스처 설정, Java 상태, 정의 결과를 분리한다. `unavailable; reason ...` 로그도 비밀 경로 없이 파싱한다.

Windows 잠금 해제 통지 뒤 공개 Maven 표본으로 격리 프로필 진단을 실행한다. 아래 두 호출은 같은 표본을 각각 새로 만든다. 증거 폴더는 공개 저장소에 넣기 전에 경로와 화면을 검토한다.

```powershell
$env:RB_CTRL_CLICK_DIAGNOSTIC='1'
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\Rocketbrain.exe' 'D:\Workspace\Rocketbrain-source-081\research\captures\ctrl-click-registered'
node test/java-ctrl-click-installed.cjs 'D:\Rocketbrain-CodeOSS\qa-install-01240-source\Rocketbrain.exe' 'D:\Workspace\Rocketbrain-source-081\research\captures\ctrl-click-candidate'
Remove-Item Env:\RB_CTRL_CLICK_DIAGNOSTIC
```

이 진단은 **격리 프로필**을 사용하며 실제 사용자 프로필의 신뢰·작업공간 설정을 복제하지 않는다. 실제 실패 창에서는 실행 파일 경로, 활성 Java 언어, 작업공간 신뢰, 유효 `editor.multiCursorModifier`, Java 상태와 같은 메서드의 Ctrl 호버·클릭·Ctrl+B·뒤로 가기를 별도로 기록한다. 정의 제공자 결과가 있는데 포인터 이동만 실패하면 제스처/좌표 쪽을, 직접 제공자도 실패하면 활성화/신뢰/JDT/프로젝트 모델 쪽을 조사한다. 호버 요청이 클릭 직후 완료될 수 있으므로 로그 개수 차이만으로 클릭 이벤트 도달을 확정하지 않는다.

원본 IntelliJ와 등록본·격리 후보에 동일 파일과 입력을 적용하기 전에는 선언 이동을 수락하지 않는다.
