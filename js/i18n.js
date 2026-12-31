// 한국어 / 영어 전환. 화면 문구는 한국어 원문을 그대로 키로 쓰고, 영어는 아래 표에서 찾는다.
// 새 문구를 추가하면 EN에도 한 줄 추가할 것 (없으면 한국어가 그대로 보임)
const EN = {
  // 상태
  '카메라 준비 중': 'Starting camera', '이 브라우저는 WebGL을 지원하지 않아요': "This browser doesn't support WebGL",
  '얼굴 인식 중': 'Face detected', '얼굴 찾는 중': 'Looking for a face', '얼굴 · 손 인식 불러오는 중': 'Loading face & hand tracking',
  '카메라 없음': 'No camera', '준비 완료': 'Ready', '인식 모델을 불러오지 못했어요 · 새로고침해 주세요': "Couldn't load tracking · Please refresh",
  '이 브라우저는 영상 촬영을 지원하지 않아요': "This browser can't record video", '마이크 없이 소리 없는 영상으로 찍어요': 'No microphone · recording without sound',
  '영상 녹화를 시작하지 못했어요': "Couldn't start recording", '영상이 저장되지 않았어요 · 다시 찍어 주세요': "The video wasn't saved · Please try again",
  '카메라를 켤 수 없어요': "Can't turn on the camera", '주소창 옆 카메라 아이콘에서 권한을 허용한 뒤 새로고침해 주세요': 'Allow camera access from the icon in the address bar, then refresh',
  '양손 손바닥을 펴서 내밀어 보세요 — 왼손 6, 오른손 7': 'Hold out both palms — 6 on the left, 7 on the right',
  // 촬영
  '4컷 사진': '4 photos', '영상': 'Video', '촬영 종류': 'Capture type', '레이아웃': 'Layout',
  '4컷 촬영 시작': 'Take 4 photos', '영상 촬영 시작': 'Start recording', '녹화 멈추기': 'Stop recording',
  '보정 전': 'Before', '누르고 있는 동안 보정 전 화면': 'Hold to see the original', '2027 효과 켜기/끄기': 'Turn the 2027 effect on or off',
  '드래그해서 옮기기 · 모서리나 스크롤로 크기 조절': 'Drag to move · Resize from the corner or by scrolling',
  '1×4 스트립': '1×4 strip', '가로 4컷': '4 in a row',
  // 2027 글자
  '2027 글자': '2027 text', '위치 초기화': 'Reset position', '글자색': 'Color', '글자 크기': 'Size', '직접 고르기': 'Custom color', '글자색 직접 고르기': 'Pick a custom color',
  '동글': 'Round', '손글씨': 'Script', '딱딱한': 'Block', '눈 오는': 'Snowy', '금박': 'Gold', '네온': 'Neon',
  '화면의 202를 드래그해서 옮기고, 모서리를 끌거나 스크롤해서 크기를 바꿔요. 손바닥 위 6 · 7도 같은 크기와 색으로 따라와요. 금박은 항상 금색이에요.':
    'Drag 202 to move it, and drag its corner or scroll to resize. The 6 and 7 on your palms match its size and color. Gold always stays gold.',
  // 톤 · 보정
  '톤': 'Tone', '원본': 'Original', '맥북 웜': 'MacBook warm', '흑백 화보': 'B&W',
  '보정': 'Retouch', '기본값': 'Defaults', '피부 보정': 'Smooth skin', '조명 보정': 'Lighting', '팔자주름': 'Smile lines', '중안부 축소': 'Shorter midface', '눈 위치를 살짝 아래로': 'Moves eyes slightly down',
  '갸름한 얼굴': 'Slim face', '얼굴 작게': 'Smaller face', '눈썹 두께': 'Brow thickness', '얇게': 'Thinner', '두껍게': 'Thicker', '눈썹 각도': 'Brow angle', '처지게': 'Lower', '올라가게': 'Higher',
  // 프레임 · 옵션
  '프레임': 'Frame', '프레임 글자색': 'Frame text color', '자동': 'Auto',
  '화이트': 'White', '블랙': 'Black', '연보라': 'Lavender', '연핑크': 'Pink', '크림': 'Cream', '버터': 'Butter', '연하늘': 'Sky', '세이지': 'Sage', '모카': 'Mocha', '버건디': 'Burgundy',
  '레드': 'Red', '핑크': 'Pink', '보라': 'Purple', '하늘': 'Blue', '노랑': 'Yellow', '그린': 'Green',
  '옵션': 'Options', '문구': 'Caption', '타이머': 'Timer', '3초': '3s', '5초': '5s', '7초': '7s', '사진 반사광': 'Glossy shine',
  '카메라 영상과 소리는 내 기기 안에서만 처리되고 어디에도 올라가지 않아요 · 촬영': 'Camera and sound stay on your device and are never uploaded · Capture',
  // 결과
  '닫기': 'Close', '네컷 완성': 'Your 4 photos', '영상 완성': 'Your video', '완성된 포토부스 사진': 'Finished photo booth picture', '사진': 'Photo', '움직이는 네컷': 'Moving photos',
  '다시 찍기': 'Retake', '사진 저장': 'Save photo', '영상 저장': 'Save video', '영상 만드는 중': 'Making your video',
  '이 브라우저는 영상 저장을 지원하지 않아요 (Chrome · Safari 최신 버전 권장)': "This browser can't save video (try the latest Chrome or Safari)",
};

let lang = 'ko';
export const getLang = () => lang;
export const t = (ko) => (lang === 'en' ? EN[ko] ?? ko : ko);

// index.html에 적힌 문구를 한 번 모아두고 언어가 바뀔 때마다 다시 적는다
const nodes = [];
const HANGUL = /[가-힣]/;
export function collectStatic(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (HANGUL.test(n.data)) { const ko = n.data.trim(), raw = n.data; nodes.push(() => (n.data = raw.replace(ko, () => t(ko)))); }
  for (const el of root.querySelectorAll('[title], [aria-label], [alt]')) for (const a of ['title', 'aria-label', 'alt']) {
    const ko = el.getAttribute(a); if (ko && HANGUL.test(ko)) nodes.push(() => el.setAttribute(a, t(ko)));
  }
}
export function applyLang(l) { lang = l === 'en' ? 'en' : 'ko'; document.documentElement.lang = lang; nodes.forEach((f) => f()); }
