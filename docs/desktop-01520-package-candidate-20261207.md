# Desktop 0.152.0 패키지 후보

**철회:** 격리 설치본을 실제 화면에서 실행하자 작업 화면이 검게 비었다.
Electron 콘솔은 `ReferenceError: ContextKeyExpr is not defined`를 기록했다.
따라서 이 설치 파일은 사용하거나 공개 릴리스로 배포하지 않는다. 뒤의
해시·시험 수치는 포장과 오프라인 검사 결과이며 실행 화면의 성공을 뜻하지
않는다. 수정본은 Desktop 0.152.1로 별도 포장한다.

2026-12-07. Code OSS 기반 Rocketbrain Desktop **0.152.0**과 내장 확장 **0.302.0**의 Windows x64 설치 파일을 만들고 별도 위치에 설치했다. 설치된 앱의 제품 버전은 0.152.0이고, 내장 확장은 0.302.0이다. 설치 파일의 크기와 SHA-256, 설치본 Workbench의 SHA-256이 패키지 영수증과 일치한다. 등록된 사용자 설치본을 교체하지 않았다.

이번 후보에는 Value Editor 셀 SQL 표현식 메뉴, 범위를 제한한 SQL Subquery as CTE, MySQL/MariaDB의 여러 테이블·뷰에 대한 Confirm Drop, 검토를 거친 기존 `.iml` 모듈의 JDT 가져오기, Java Run·Services 기본 화면 등록이 포함된다. 각 기능의 범위는 [Value Editor](datagrip-grid-cell-expression-source-152.md), [CTE](datagrip-sql-subquery-cte-source-152.md), [다중 Drop](confirm-drop-multi-01520-source.md), [`.iml` 모듈](idea-existing-iml-module-source-152.md), [Run·Services](java-run-services-view-registration-152.md)에 적었다.

전체 오프라인 시험은 **4,403건 중 4,075 통과·328 건너뜀·실패 0**이었다. 이 시험은 최종 문서와 Windows `.iml` 시험 경로 수정을 반영하기 전에 시작했고, 경로 수정에 관련된 집중 시험은 **9/9 통과**했다. [PR #60](https://github.com/Fenrindale/Rocketbrain/pull/60)의 현재 공개 CI는 Windows 오프라인·VSIX 검사 2건을 포함해 **8/8 통과**했다. 확장 VSIX **41개 파일**의 내용·CRC와 공개 소스 검사 **5,126개 파일·실패 0**도 확인했다.

| 산출물 | SHA-256 |
| --- | --- |
| `rocketbrain-0.302.0.vsix` | `fbf58addd83595f91d8a99b8256052168904c0cb69ed91baa2e4e2b62095356a` |
| `RocketbrainDesktop-0.152.0-win32-x64-setup.exe` | `df4539a2c8179368ba4a5fd16c6bac06c507c7433c7e5c6055063ddc477778e2` |
| 설치본 Workbench | `9e628c656426b849ceb56ce42c2acdfd5a6bfd5246c39c23a84fe5c06d61b233` |

영수증과 설치 파일은 `D:\Rocketbrain-CodeOSS\packages\qa-01520-source160-20261207`에 있다. 설치 파일 크기는 **219,069,157바이트**이고, 격리 설치 위치는 `D:\Rocketbrain-CodeOSS\qa-install-01520-source160`이다. 패키지 생성과 설치본의 실제 Java·DB 화면 동작은 별도 수락 단계다.

격리된 IntelliJ IDEA 원본의 공개 Java 표본에서는 Ctrl 호버 링크·메서드 안내와 Ctrl+클릭 선언 이동을 실제 입력으로 확인했다. 이 입력은 진단 관문을 사용했으므로 정식 P0 쌍 수락으로 올리지 않았다. DataGrip 원본은 첫 실행 신뢰 화면 뒤 라이선스 화면으로 전환되어 DB 화면 입력을 수락하지 않았다. [Java 원본 관찰](java-navigation-paired-review.md) · [DataGrip 원본 관찰](datagrip-reference-paired-review.md)

Rocketbrain 설치본의 Java Ctrl+클릭·DB 화면은 아직 같은 조건의 입력으로 확인되지 않았다. 따라서 216행 집계는 구현 181·부분 17·미구현 6·호스트 제공 12로 유지하며, 원본·설치본 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**다. 이 후보는 공개 릴리스로 게시하지 않았다.
