# Invalidate Caches 범위와 흐름

기준: `57184aa6`. 관련 감사 항목: `IDEA-CACHE-INVALIDATE-097`, `P0-SCREEN-040`.

[IntelliJ IDEA 2026.3 공식 설명](https://www.jetbrains.com/help/idea/2026.3/invalidate-caches.html)은 기본 무효화가 해당 IDE 버전의 모든 프로젝트 캐시에 적용되며, 실제 삭제는 재시작 때 시작된다고 명시한다. `Just restart`는 선택한 삭제를 적용하지 않는다. Local History, VCS Log, 내장 브라우저 캐시는 별도 선택 항목이다.

Rocketbrain의 이번 구현 범위는 **현재 로컬 프로젝트의 기본 Rocketbrain Java 인덱스**다. `context.storageUri/java`는 JDT 언어 엔진의 작업 데이터와 인덱스 세대가 사용하는 확장 소유 폴더다. 별도로 연결한 source-only Java 인덱스가 있으면 먼저 분리하도록 요청한다. 전역 확장 저장소의 `java-engine`에는 관리형 JDK와 JDT 설치물이 있어 삭제하지 않는다. 다른 프로젝트 저장소, Local History, VCS Log, 브라우저 캐시·쿠키도 삭제하지 않는다. 추가 세 항목은 대화상자에서 이유와 함께 비활성으로 남는다. 이 기능은 원본의 모든 프로젝트 캐시 무효화와 동등하지 않다.

`File > Invalidate Caches…`에서 Cancel은 요청을 저장하지 않는다. `Just Restart`는 캐시 요청 없이 재시작한다. `Invalidate and Restart`는 저장소 경계와 하위 항목을 검사하고 작업 공간 상태에 요청을 저장한 뒤 재시작을 요청한다. 그 시점의 파일은 유지된다. 다음 확장 활성화는 Java 엔진 시작 전에 저장된 작업 공간·저장소 결합을 다시 확인하고, 해당 `java` 폴더를 같은 확장 저장소 안의 격리 이름으로 옮긴 다음 삭제한다. 기존 인덱스 세대 포인터도 지운다. 재시작 요청이 실패하면 예약을 취소한다. 삭제 전 검사가 실패하면 이전 캐시를 유지하고 오류를 알린다. 격리 후 삭제가 실패하면 새 인덱스 경로로 계속 시작하고 남은 폴더의 검토 필요성을 알린다. 사용자는 대화상자에서 다시 시도하거나 File > Cache Recovery > Repair IDE…를 사용할 수 있다.

`Just Restart`는 이전 실행에서 남아 있는 캐시 삭제 예약까지 먼저 취소한다. 예약 취소가 실패하면 재시작도 진행하지 않고 오류를 보여 준다.

검증: 임시 프로필 아래에 만든 캐시만 대상으로 예약·취소·재시작 뒤 삭제, 다른 저장소 보존, 잘못된 작업 공간 결합, 리디렉션, 재시작 실패, 이름 변경 실패, 삭제 실패를 소스 테스트로 확인한다. `test/java-cache-invalidation.test.js`와 `test/desktop-workbench.test.js`가 해당 경로를 다룬다. Windows 잠금 해제 통보 전에는 IntelliJ 원본과 Rocketbrain 설치본 GUI에 입력하지 않았다.
