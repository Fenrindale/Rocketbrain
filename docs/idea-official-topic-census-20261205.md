# IntelliJ IDEA 2026.3 공식 주제 목록의 범위

2026-12-05. [공식 sitemap](https://www.jetbrains.com/help/idea/2026.3/sitemap.xml)과 [공식 주제 색인](https://www.jetbrains.com/help/idea/2026.3/llms.txt)의 링크·제목만 수집했다. [기계 판독 목록](idea-official-topic-census-20261205.json)은 `node scripts/build-idea-official-topic-census-103.mjs`로 재생성할 수 있다. JetBrains 코드·바이너리·아이콘은 읽지 않았다.

| 항목 | 수 |
| --- | ---: |
| sitemap URL | 1,276 |
| HTML 도움말 주제 | 1,275 |
| 공식 색인에서 제목과 분류를 찾은 주제 | 1,275 |
| 기존 216행 기능표나 보충 요구사항이 해당 주제를 직접 링크한 경우 | 96 |
| 기존 요구사항의 직접 링크가 없는 주제 | 1,179 |
| 이전 [UI Reference 본문 검토](idea-ui-reference-body-review-20261202.json)에 포함된 주제 | 283 |
| 기록된 본문 검토가 없는 주제 | 992 |
| 본 조사에서 본문을 읽고 기능 흐름으로 분류한 주제 | 0 |
| 본 조사에서 원본 또는 Rocketbrain 설치본 입력을 관찰한 주제 | 0 |

**2026-12-06 후속 상태:** 위의 본문 미검토 **992개**는 이 색인을 만들던 시점의 값이다. 이후 [본문 검토 추가분](idea-official-body-review-addendum-20261205.json)과 105~131 추가 원장에 고유 주제 989개가 기록됐고, 기존 UI Reference 283개 및 [가져오기 본문 검토](idea-import-official-body-review-104.json)의 나머지 3개를 합하면 색인의 1,275개 주제 모두 본문 검토 기록이 있다. [누락 digest 보강](idea-official-body-digest-backfill-133.json)은 기존 검토 기록의 원문 무결성 정보를 보탰다. 이는 독립 동작 분류나 원본·Rocketbrain 설치본 화면 수락의 완료를 뜻하지 않는다. 현재 범위는 [전수조사 상태](census-closure-status-151.md)에 정리했다.

공식 색인은 27개 분류에 1,247개 주제를 두고, 나머지 28개는 최상위 링크로 제시한다. 그중 **UI Reference 283개**, **JVM frameworks 151개**, **Database Tools and SQL 123개**다. UI Reference 283개는 이전 조사에서 본문을 검토했지만 실제 설치본 입력을 본 것은 아니다. 도움말 한 주제와 독립 기능 하나는 같은 단위가 아니며, 직접 링크가 없는 1,179개를 미구현 기능으로 계산하지 않는다. 이 목록은 기존 216행을 제품 전체 기능 수로 오해하지 않기 위한 **조사 대상의 상한이 아닌 발견 목록**이다.

다음 분류는 이전 UI Reference 본문 검토의 여섯 신규 후보와 기존 화면 계약의 대응 관계를 먼저 정리하고, 나머지 992개 주제에서 독립 입력 흐름을 찾는다. 공식 설명과 실제 원본 조작 결과는 별도 채널로 기록한다. Windows 잠금 해제 통보 전에는 IntelliJ IDEA나 Rocketbrain에 새 화면 입력을 보내지 않았다. DataGrip의 [공식 주제 조사](datagrip-official-topic-census-20261202.json) 557개와도 중복 기능을 구분해야 한다.
