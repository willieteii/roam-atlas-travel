const palettes = {
  austria: ['#a5d0d0','#f5d8a7','#668a85','#436e70','#2b6266','#d2a477'],
  japan: ['#edc7bf','#f9e5c3','#9c929e','#637a83','#547b78','#bf6556'],
  italy: ['#e3bd8b','#f7dfad','#ad9171','#8c9b73','#617e61','#bf8059'],
  france: ['#a8c7d1','#efcfad','#809a9d','#617b7d','#587a70','#c1a184'],
  switzerland: ['#a6c9d5','#e9ddbd','#8198a2','#587c80','#346c70','#b58961'],
  spain: ['#e5af83','#f7d99c','#b68b70','#a19a69','#74845e','#bd7956'],
  korea: ['#b6c9c2','#f1d7b0','#8a9d91','#607e70','#577e73','#a86c50'],
  uk: ['#a9bdc8','#e6d8c3','#81929d','#657d81','#486e73','#b18b67'],
  germany: ['#a6c5c6','#ead9b4','#809588','#57756b','#47736c','#b68865'],
  thailand: ['#a8c7b3','#f2d5a2','#849b7a','#688b70','#477c6e','#c28846'],
  portugal: ['#c5d5d1','#f3d3aa','#ad9b83','#88977c','#5c8a88','#b76d52'],
  greece: ['#a8cedb','#f3dfba','#8dabb2','#6c909b','#438ca0','#c68e6b'],
  usa: ['#a7c5d1','#f3d4ae','#8498a2','#627f85','#46757d','#b78661'],
  canada: ['#a8c9c9','#e5dec2','#8098a1','#597b78','#467b7a','#af7659'],
  australia: ['#a7cdd5','#f1d3a5','#a7957f','#82977c','#518b85','#b87756'],
  'new-zealand': ['#abcbd1','#e7dcc0','#849aa1','#65827b','#427e79','#b68866']
};
function monument(id, roof) {
  const arch = (x,y) => `<path d="M${x} ${y}v-9a4 4 0 0 1 8 0v9Z" fill="#886c51"/>`;
  if(id === 'australia') return `<g fill="#eee3c6" stroke="#b6a68e" stroke-width="1.5"><path d="M-53 0Q-41 -40 -19 -58L-23 0Z"/><path d="M-30 0Q-12 -53 11 -68L9 0Z"/><path d="M0 0Q22 -36 47 -43L46 0Z"/><path d="M-56 0h106v7H-56Z" fill="#b28b67"/></g>`;
  if(id === 'greece') return `<g fill="#e4c9a1" stroke="#ae9274" stroke-width="1.5"><path d="M-49 -39 0 -58 49 -39Z"/><path d="M-47 -39h94v6h-94Z"/>${[-37,-23,-9,5,19,33].map(x=>`<path d="M${x} -33h8v31h-8Z"/>`).join('')}<path d="M-50 -2h100v6H-50Z"/></g>`;
  if(id === 'portugal') return `<g stroke="#806b52" stroke-width="1.5"><path d="M-35 0v-35l8 -7h48l12 8V0Z" fill="#d3a050"/><path d="M-27 -42h48l9 6h-65Z" fill="#f2d19a"/><path d="M-26 -32h12v14h-12Zm17 0h12v14H-9Zm17 0h12v14H8Z" fill="#719494"/><circle cx="-22" cy="1" r="5" fill="#5b6055"/><circle cx="21" cy="1" r="5" fill="#5b6055"/></g>`;
  if(id === 'usa' || id === 'canada') return `<g fill="#7e837c" stroke="#65736f" stroke-width="1.5"><path d="M-52 0v-28h17V0m4 0v-43h20V0m4 0v-57H9V0m5 0v-35h18V0m4 0v-23h16V0Z"/><path d="M-2 -57v-23h4v23Z"/><path d="M-27 -36h11m-11 7h11m14-21h8m-8 8h8m14 14h7" stroke="#e1c79a"/></g>`;
  if(id === 'new-zealand') return `<g fill="#c99976" stroke="#916d54" stroke-width="1.5"><path d="M-40 0v-24l20 -15 20 15V0m-2 0v-28l18 -14 24 15V0Z"/><path d="m-45 -24 25 -20 25 20m-10 -3 21 -19 29 19" fill="#8e6553"/><path d="M-28 -20h10v10h-10Zm43-4h10v10H15Z" fill="#788b81"/></g>`;
  if(id === 'france') return `<g fill="#665c4e"><path d="M-28 0Q-8 -36 -4 -91L0 -105 4 -91Q8 -36 28 0H19L8 -25H-8L-19 0Z"/><path d="M-14 -43h28v4h-28Zm7-24h14v3H-7Z"/></g><path d="m-11 -31 22 -17m-22 0 22 17" stroke="#e4c5a0" stroke-width="2"/>`;
  if(id === 'italy') return `<g><path d="M-52 0v-42Q-12 -58 50 -38V0Z" fill="#d5a578"/><path d="M-52 -42Q-12 -58 50 -38v8Q-8 -47 -52 -32Z" fill="#e6bd89"/>${[-42,-27,-12,3,18,33].map((x,i)=>arch(x,-6)+arch(x,-23-(i<3?3:0))).join('')}</g>`;
  if(id === 'uk') return `<g fill="#d4b17a" stroke="#806b52" stroke-width="1.4"><path d="M-12 0v-67h24V0Z"/><path d="M-16 -67 0 -95 16 -67Z" fill="#756e5d"/><circle cx="0" cy="-55" r="8" fill="#f4dfab"/><path d="M0 -61v6l4 3M-6 -40v28m12-28v28" fill="none"/></g>`;
  if(id === 'spain') return `<g fill="#d5a278" stroke="#9d7254" stroke-width="1.5"><path d="M-35 0v-30h70V0Z"/>${[-26,-9,9,26].map((x,i)=>`<path d="M${x-6} -25l2 -${35+(i%2)*12} 4 -13 4 13 2 ${35+(i%2)*12}Z"/>`).join('')}</g>`;
  if(id === 'thailand' || id === 'korea') return `<g fill="#d5a475" stroke="#936845" stroke-width="1.5"><path d="M-34 0v-28h68V0Z"/><path d="M-42 -27 0 -48 42 -27Z" fill="${roof}"/><path d="M-20 -43 0 -62 20 -43Z" fill="${roof}"/><path d="M-5 -58 0 -78 5 -58Z" fill="#d4aa62"/><path d="M-22 -20v15m15-15v15m15-15v15m15-15v15" stroke-width="4"/></g>`;
  if(id === 'germany') return `<g fill="#eee0bd" stroke="#8a8069" stroke-width="1.5"><path d="M-38 0v-33h76V0Z"/><path d="M-22 -25v-34h14v34m25 0v-28h13v28"/><path d="m-26 -59 11 -21 11 21Zm39 6 10 -19 11 19Z" fill="#71877c"/><path d="M-30 -23v11m15-11v11m15-11v11m15-11v11m15-11v11" stroke-width="4"/></g>`;
  return null;
}
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function generatedPalette(id) {
  const hue = [...id].reduce((n,c) => (n * 31 + c.charCodeAt(0)) % 360, 17);
  return [`hsl(${hue} 29% 75%)`, '#f2dcb8', `hsl(${hue} 15% 61%)`, `hsl(${hue} 22% 43%)`, `hsl(${hue} 30% 36%)`, '#b98762'];
}
export function landscape(id = 'austria', wide = false) {
  const [sky, light, far, mid, water, roof] = palettes[id] || generatedPalette(id);
  const rand = rng(92 + id.length * 41);
  const ridge = 'M0 148 35 126 54 130 84 96 102 102 121 82 147 106 168 110 192 132 217 115 242 91 257 99 278 75 292 83 318 120 336 108 362 121 390 94 402 99 426 72 443 86 463 84 486 112 504 115 526 136 549 114 566 118 592 92 610 95 634 69 655 82 677 80 699 108 722 102 739 76 751 81 782 34 796 43 808 41 827 69 845 75 867 107 884 88 897 86 916 61 928 70 942 67 960 91 976 94 1000 125 1000 179 0 179Z';
  const peaks = [
    `<path d="${ridge}" fill="${far}"/>`,
    `<path d="M84 96 102 102 121 82 147 106 131 99 123 100 117 93 105 108 97 105Z M242 91 257 99 278 75 292 83 318 120 297 104 286 91 281 96 275 87 259 108Z M390 94 402 99 426 72 443 86 463 84 486 112 463 94 449 97 437 91 430 82 411 107Z M592 92 610 95 634 69 655 82 677 80 699 108 672 91 660 94 647 86 637 76 617 106Z M739 76 751 81 782 34 796 43 808 41 827 69 845 75 867 107 843 89 831 86 812 57 803 64 786 46 776 62 766 61 749 91Z M884 88 897 86 916 61 928 70 942 67 960 91 943 80 935 85 919 71 903 97Z" fill="#eee9d8" opacity=".87"/>`,
    `<path d="M121 82 135 117 168 151 150 121Z M278 75 288 111 324 146 309 121Z M426 72 442 111 483 149 463 112Z M634 69 650 106 690 142 675 111Z M782 34 797 82 823 113 847 132 827 96 812 57 802 65Z M916 61 931 106 967 133 950 102Z" fill="${mid}" opacity=".75"/>`,
    `<path d="M782 34 774 64 756 89 735 108 754 100 769 88 777 73 787 61Z M426 72 418 96 394 119 414 109 432 91Z M634 69 627 91 603 112 622 105 638 82Z" fill="#d6d9c6" opacity=".65"/>`
  ];
  if(id === 'japan') peaks.push(`<path d="M390 151Q465 126 520 53L537 53Q594 121 677 151Z" fill="#8793a2"/><path d="m487 97 33 -44h17l38 45-25 -12-12 7-10 -13-14 12-8 -6Z" fill="#eee4d9"/>`);
  let trees = '';
  for(let i=0;i<95;i++) {
    const x=rand()*1000, y=180+rand()*35, h=7+rand()*20;
    trees += `<path d="M${x} ${y-h} l-${h*.34} ${h*.77} h${h*.68}Z" fill="#305b55" opacity="${.4+rand()*.5}"/>`;
  }
  let houses = '';
  const village = ['austria','switzerland'].includes(id);
  for(let i=0;i<30;i++){
    const x=550+rand()*400, y=199+rand()*23, w=8+rand()*13, h=8+rand()*14;
    houses += `<path d="M${x} ${y}v-${h}h${w}v${h}Z" fill="#e9d3ad"/><path d="M${x-3} ${y-h}l${w/2+3} -7 ${w/2+3} 7Z" fill="${roof}"/><path d="M${x+3} ${y-h+3}v4 m5 -4v4" stroke="#5b6256" stroke-width="2"/>`;
  }
  let landmark = village
    ? `<g transform="translate(752 204)"><path d="M-8 0v-34h16V0" fill="#e4caa1"/><path d="M-12 -34L0 -65 12 -34Z" fill="#63796d"/><path d="M-3 -27v8m6-8v8" stroke="#58665b" stroke-width="3"/></g>`
    : id === 'japan'
      ? `<g transform="translate(735 206)" fill="#b75f4c" stroke="#684b44" stroke-width="2"><path d="M-26 0v-53h52V0Z"/><path d="M-42 -51l42 -13 42 13Zm7-20 35 -12 35 12Zm8-18 27 -12 27 12Z"/><path d="M-19 -68h38v-13h-38Z"/></g>`
      : `<g transform="translate(735 210)" fill="#dfbd93" stroke="#927b60" stroke-width="2"><path d="M-54 0v-48l58 -15 52 18V0Z"/><path d="M-60 -48l64 -20 58 22 -58 -14Z" fill="${roof}"/><path d="M-42 -36v13m15-17v14m15-18v14m16-17v15m16-10v14m16-9v14" stroke-width="5"/></g>`;
  if (monument(id, roof)) landmark = `<g transform="translate(${wide ? 750 : 610} 215) scale(${wide ? 1 : 1.25})">${monument(id, roof)}</g>`;
  if (id === 'japan') landmark = `<g transform="translate(${wide ? 750 : 600} 210) scale(1.15)" fill="#af5e49" stroke="#704d40" stroke-width="2"><path d="M-25 0v-30h50V0Z"/><path d="M-35 -30 0 -42 35 -30Zm5 -22 30 -11 30 11Zm6 -18 24 -10 24 10Z"/><path d="M-20 -32v-19h40v19Zm5 -22v-15h30v15Z"/></g>`;
  let ripples = '';
  for(let i=0;i<95;i++){
    const x=rand()*1000,y=225+rand()*85;
    ripples += `<path d="M${x} ${y}h${5+rand()*38}" stroke="#e9dfbf" opacity="${.08+rand()*.22}" stroke-width="1"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" class="landscape" viewBox="0 0 1000 310" preserveAspectRatio="xMidYMid slice" role="img" aria-label="旅行風景插畫">
  <defs><linearGradient id="sky-${id}${wide}" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${light}"/></linearGradient>
  <linearGradient id="lake-${id}${wide}" x2="0" y2="1"><stop stop-color="${mid}"/><stop offset="1" stop-color="${water}"/></linearGradient>
  <filter id="grain-${id}${wide}"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch"/></filter></defs>
  <path fill="url(#sky-${id}${wide})" d="M0 0h1000v310H0Z"/>
  <circle cx="843" cy="43" r="24" fill="#f8e7bd" opacity=".8"/>
  <g fill="#f8e8cf" opacity=".5"><path d="M180 38q42 -13 90 0t80 0q-52 9 -101 6Z"/><path d="M530 24q45 -9 89 0t62 2q-60 7 -112 3Z"/></g>
  ${peaks.join('')}<path d="M0 168 Q70 128 151 159 T315 155 T475 151 T640 158 T803 147 T1000 156 V222H0Z" fill="${mid}"/>
  <path d="M0 186 Q90 145 185 180 T370 172 T555 174 T740 168 T1000 175 V225H0Z" fill="${far}" opacity=".7"/>
  <path d="M0 202 Q150 173 260 192 T495 190 T730 184 T1000 186 V232H0Z" fill="#577568"/>
  ${trees}${houses}${landmark}
  <path d="M0 220 Q180 209 350 222 T680 220 T1000 218 V310H0Z" fill="url(#lake-${id}${wide})"/>
  ${ripples}<path d="M0 266 Q50 243 99 260 T192 275 L270 310H0Z" fill="#385f55"/>
  <path d="M0 280 Q55 262 108 276 T208 310H0Z" fill="#456b57"/>
  <rect width="1000" height="310" filter="url(#grain-${id}${wide})" opacity=".095" style="mix-blend-mode:multiply"/>
  </svg>`;
}
