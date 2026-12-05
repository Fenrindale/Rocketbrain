# NetBeans Ant 프로젝트 열기 소스 범위

2026-12-04. [IntelliJ IDEA 2026.3의 NetBeans 이전 안내](https://www.jetbrains.com/help/idea/2026.3/netbeans.html.md)는 NetBeans 프로젝트의 폴더를 열고 `.nbproject`와 `build.xml`을 보존하며, Ant 통합은 별도 플러그인 조건이라고 설명한다.

Rocketbrain은 기존에 `build.xml`을 발견하면 일반 Java 소스 가져오기를 막고, 지원하지 않는 빌드 파일을 다시 고르라고 안내했다. 현재 소스 후보에서는 루트의 물리적 `.nbproject` 폴더·`build.xml` 파일·Java 소스가 함께 확인된 경우에 한해 이 폴더를 기존 Java 소스 검토로 보낸다. 직접 `src`에 놓인 Java 파일은 소스 루트 후보로 제시한다. 검토·신뢰·새 창 열기와 Project from Existing Sources 구성 단계에서 NetBeans 메타데이터와 Ant 파일은 실행하거나 수정하지 않는다. 일반 Ant 폴더에는 이 예외를 적용하지 않는다.

`src/java/project-import.test.js`의 66개 시험이 통과했다. 이 검사는 합성 NetBeans 폴더의 소스 경로·새 창 인계·구성 단계·기존 파일 보존을 확인한다. 실제 NetBeans 프로젝트의 JDT 모델 완성과 원본 IntelliJ의 같은 입력·화면은 아직 검증하지 않았다. Ant 빌드 실행과 플러그인 기능도 이 변경에 포함되지 않는다.
