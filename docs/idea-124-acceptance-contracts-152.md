# IntelliJ 공식 흐름 124개 수락 계약

2026-12-06 요구사항 초안. [기계 검증 원장](idea-124-acceptance-contracts-152.json)은 [124개 흐름 대응표](idea-124-flow-map-151.json)의 각 ID에 진입점, 적용 조건, 사용자 동작, 표시 화면, 취소·오류·성공·재열기 결과를 연결한다. 공식 문서 본문에서 설명하지 않은 결과는 `unknown-from-official-text`로 남겼다. 본문 요약은 원문을 짧게 풀어 쓴 기록이며, 문서 제목을 기능 건수로 세지 않았다.

| 구분 | 수 |
| --- | ---: |
| 별도 세부 계약이 필요한 흐름 | 77 |
| 플러그인·프로젝트 등의 조건부 흐름 | 46 |
| 기존 행의 세부 흐름 | 1 |
| 출처 URL와 기록된 본문 SHA-256 | 181 |
| 진입·동작·성공 결과가 문서에 있는 흐름 | 124 |
| 화면 종류가 문서에 있는 흐름 | 124 |
| 취소·되돌림 결과가 문서에 있는 흐름 | 3 |
| 오류·부정 결과가 문서에 있는 흐름 | 13 |
| 재열기·재시작 결과가 문서에 있는 흐름 | 6 |
| 원본과 Rocketbrain 설치본의 같은 입력으로 수락한 흐름 | 0 |

우선순위는 P0부터 P3까지, 같은 우선순위에서는 별도 계약과 조건부 계약 순으로 배치했다. 공식 본문 173페이지에 이미 정리된 진입·동작·결과 기록을 연결했다. 요약 기록이 없던 UI 참조 8페이지는 같은 공식 URL을 다시 읽어 짧게 보강했고, 기존에 기록된 본문 해시와 연결했다.

[Create Test](https://www.jetbrains.com/help/idea/2026.3/create-tests.html)의 대화창과 테스트 생성, [Repair IDE](https://www.jetbrains.com/help/idea/2026.3/repair-ide.html)의 단계별 복구, [Services](https://www.jetbrains.com/help/idea/2026.3/using-services-tool-window.html)의 도구창은 문서상 표시 화면이다. 창 종류가 확인된 124건도 **설치본에서의 위치나 동작을 수락한 건수는 0**이다. 정확한 원본 화면 배치는 모두 미관찰이다. [파일 캐시 충돌](https://www.jetbrains.com/help/idea/2026.3/file-cache-conflict.html)의 Diff Viewer 안에서 파일 시스템 버전이 왼쪽, IDE 버전이 오른쪽이라는 상대 배치만 문서 근거로 기록했다.

`node scripts/build-idea-124-acceptance-contracts-152.mjs`는 124개 ID와 결정, 공식 URL 181개, SHA-256, 8개 보강 기록, 수락 상태와 생성 원장의 변동을 검사한다. 검사가 통과해도 실제 UI의 배치·취소·오류·재열기 동작이 확인된 것은 아니다.
