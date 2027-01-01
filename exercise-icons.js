/* GymLog 純離線 OLED 動作姿勢 SVG 圖示庫（零外部連結） */
(() => {
  'use strict';

  // Color tokens for consistent OLED line-art diagrams:
  // Body silhouette: #E8EDF5 | Equipment/Bench: #6E7787
  // Force arrow: #30D158 (emerald) | Target muscle hotspot: #FF9F0A (amber)
  const SVG_DEFS = {
    bench_press: `
      <rect x="10" y="42" width="44" height="4.5" rx="2" fill="#6E7787"/>
      <line x1="16" y1="46.5" x2="16" y2="54" stroke="#6E7787" stroke-width="2.5" stroke-linecap="round"/>
      <line x1="48" y1="46.5" x2="48" y2="54" stroke="#6E7787" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="17" cy="36" r="4" fill="#E8EDF5"/>
      <line x1="21" y1="38" x2="43" y2="38" stroke="#E8EDF5" stroke-width="3.5" stroke-linecap="round"/>
      <polyline points="43,38 51,46 53,54" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="27,37 27,23" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <line x1="16" y1="21" x2="38" y2="21" stroke="#9BA3B0" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="14" y="15" width="3.5" height="12" rx="1.5" fill="#9BA3B0"/>
      <rect x="36.5" y="15" width="3.5" height="12" rx="1.5" fill="#9BA3B0"/>
      <circle cx="27" cy="37" r="4.5" fill="#FF9F0A" fill-opacity="0.28"/>
      <circle cx="27" cy="37" r="2.6" fill="#FF9F0A"/>
      <path d="M27 14 L27 8 M23.5 11.5 L27 8 L30.5 11.5" fill="none" stroke="#30D158" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    machine_press: `
      <path d="M16 52 L16 24 M16 40 L29 40" fill="none" stroke="#6E7787" stroke-width="3" stroke-linecap="round"/>
      <line x1="48" y1="14" x2="48" y2="52" stroke="#6E7787" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="22" cy="20" r="4" fill="#E8EDF5"/>
      <polyline points="22,25 22,38 34,38 36,52" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="23,28 33,31 44,28" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="44" y1="22" x2="44" y2="34" stroke="#9BA3B0" stroke-width="3" stroke-linecap="round"/>
      <circle cx="26" cy="29" r="4.5" fill="#FF9F0A" fill-opacity="0.28"/>
      <circle cx="26" cy="29" r="2.6" fill="#FF9F0A"/>
      <path d="M36 19 L46 19 M42.5 15.5 L46 19 L42.5 22.5" fill="none" stroke="#30D158" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    chest_fly: `
      <circle cx="32" cy="15" r="4.2" fill="#E8EDF5"/>
      <line x1="32" y1="21" x2="32" y2="41" stroke="#E8EDF5" stroke-width="4" stroke-linecap="round"/>
      <polyline points="26,54 29,41 35,41 38,54" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12 29 Q17 22 28 26" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <path d="M52 29 Q47 22 36 26" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <circle cx="11" cy="30" r="2.6" fill="#9BA3B0"/>
      <circle cx="53" cy="30" r="2.6" fill="#9BA3B0"/>
      <circle cx="32" cy="27" r="5" fill="#FF9F0A" fill-opacity="0.28"/>
      <circle cx="32" cy="27" r="2.8" fill="#FF9F0A"/>
      <path d="M14 38 Q20 42 25 36 M22 35 L25.5 35.8 L24.5 39.2" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M50 38 Q44 42 39 36 M42 35 L38.5 35.8 L39.5 39.2" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    dips: `
      <line x1="16" y1="30" x2="16" y2="54" stroke="#6E7787" stroke-width="3" stroke-linecap="round"/>
      <line x1="48" y1="30" x2="48" y2="54" stroke="#6E7787" stroke-width="3" stroke-linecap="round"/>
      <line x1="12" y1="30" x2="22" y2="30" stroke="#9BA3B0" stroke-width="3" stroke-linecap="round"/>
      <line x1="42" y1="30" x2="52" y2="30" stroke="#9BA3B0" stroke-width="3" stroke-linecap="round"/>
      <circle cx="32" cy="14" r="4" fill="#E8EDF5"/>
      <polyline points="32,19 32,36 28,48" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="32,36 36,48" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round"/>
      <polyline points="26,22 20,25 19,30" fill="none" stroke="#E8EDF5" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="38,22 44,25 45,30" fill="none" stroke="#E8EDF5" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="32" cy="24" r="4.5" fill="#FF9F0A" fill-opacity="0.28"/>
      <circle cx="32" cy="24" r="2.6" fill="#FF9F0A"/>
      <path d="M55 24 L55 12 M52 15.5 L55 12 L58 15.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    lat_pulldown: `
      <line x1="12" y1="12" x2="52" y2="12" stroke="#9BA3B0" stroke-width="3" stroke-linecap="round"/>
      <line x1="32" y1="6" x2="32" y2="12" stroke="#6E7787" stroke-width="2"/>
      <circle cx="32" cy="24" r="4" fill="#E8EDF5"/>
      <line x1="32" y1="29" x2="32" y2="45" stroke="#E8EDF5" stroke-width="3.8" stroke-linecap="round"/>
      <polyline points="17,12 20,24 27,31" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="47,12 44,24 37,31" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="22" y="47" width="20" height="4" rx="2" fill="#6E7787"/>
      <circle cx="28" cy="35" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="36" cy="35" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="28" cy="35" r="2.2" fill="#FF9F0A"/>
      <circle cx="36" cy="35" r="2.2" fill="#FF9F0A"/>
      <path d="M11 19 L11 31 M8 27.5 L11 31 L14 27.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M53 19 L53 31 M50 27.5 L53 31 L56 27.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    row: `
      <line x1="10" y1="32" x2="26" y2="32" stroke="#6E7787" stroke-width="2" stroke-dasharray="3 2"/>
      <rect x="10" y="46" width="42" height="4" rx="2" fill="#6E7787"/>
      <circle cx="42" cy="18" r="4" fill="#E8EDF5"/>
      <polyline points="40,23 36,39 20,44" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="39,26 48,33 27,32" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="25" y1="28" x2="25" y2="36" stroke="#9BA3B0" stroke-width="3" stroke-linecap="round"/>
      <circle cx="39" cy="30" r="4.8" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="39" cy="30" r="2.7" fill="#FF9F0A"/>
      <path d="M18 22 L30 22 M26.5 18.5 L30 22 L26.5 25.5" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    deadlift: `
      <line x1="10" y1="53" x2="54" y2="53" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="43" cy="17" r="4" fill="#E8EDF5"/>
      <polyline points="39,21 24,30 28,43 27,52" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="36" y1="24" x2="38" y2="45" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <circle cx="38" cy="46" r="5.5" fill="none" stroke="#9BA3B0" stroke-width="2.8"/>
      <circle cx="38" cy="46" r="1.8" fill="#9BA3B0"/>
      <circle cx="25" cy="32" r="4.8" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="25" cy="32" r="2.7" fill="#FF9F0A"/>
      <path d="M15 36 L15 22 M11.5 25.5 L15 22 L18.5 25.5" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    squat: `
      <line x1="14" y1="54" x2="50" y2="54" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="35" cy="15" r="4" fill="#E8EDF5"/>
      <line x1="20" y1="20" x2="46" y2="20" stroke="#9BA3B0" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="18" y="15" width="3.5" height="10" rx="1.4" fill="#9BA3B0"/>
      <rect x="44.5" y="15" width="3.5" height="10" rx="1.4" fill="#9BA3B0"/>
      <polyline points="33,20 26,35 39,39 34,53" fill="none" stroke="#E8EDF5" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="34" cy="38" r="5" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="34" cy="38" r="2.8" fill="#FF9F0A"/>
      <path d="M14 39 L14 27 M11 30.5 L14 27 L17 30.5" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    split_squat: `
      <line x1="10" y1="54" x2="54" y2="54" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="33" cy="14" r="4" fill="#E8EDF5"/>
      <line x1="33" y1="19" x2="32" y2="34" stroke="#E8EDF5" stroke-width="3.5" stroke-linecap="round"/>
      <polyline points="32,34 44,38 43,53" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="32,34 21,45 13,44" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="10" y="45" width="8" height="8" rx="2" fill="#6E7787"/>
      <circle cx="39" cy="38" r="4.8" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="39" cy="38" r="2.7" fill="#FF9F0A"/>
      <path d="M51 35 L51 23 M48 26.5 L51 23 L54 26.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    leg_extension: `
      <path d="M16 20 L16 42 L34 42" fill="none" stroke="#6E7787" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="25" y1="42" x2="25" y2="54" stroke="#6E7787" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="22" cy="17" r="4" fill="#E8EDF5"/>
      <polyline points="22,22 22,38 35,38 48,29" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="49" cy="28" r="3" fill="#9BA3B0"/>
      <circle cx="30" cy="38" r="4.6" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="30" cy="38" r="2.6" fill="#FF9F0A"/>
      <path d="M40 46 Q49 43 52 35 M48.5 36.5 L52.3 34.5 L53.5 38.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    calf_raise: `
      <rect x="20" y="48" width="24" height="6" rx="2" fill="#6E7787"/>
      <circle cx="32" cy="12" r="4" fill="#E8EDF5"/>
      <polyline points="32,17 32,33 30,45 36,48" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="30" cy="41" r="4.8" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="30" cy="41" r="2.7" fill="#FF9F0A"/>
      <path d="M46 42 L46 28 M43 31.5 L46 28 L49 31.5" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    hip_thrust: `
      <rect x="10" y="34" width="13" height="19" rx="2.5" fill="#6E7787"/>
      <line x1="10" y1="53" x2="54" y2="53" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="15" cy="27" r="3.8" fill="#E8EDF5"/>
      <polyline points="20,31 35,31 47,35 47,52" fill="none" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="35" cy="26" r="4" fill="none" stroke="#9BA3B0" stroke-width="2.5"/>
      <circle cx="35" cy="31" r="4.8" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="35" cy="31" r="2.7" fill="#FF9F0A"/>
      <path d="M35 19 L35 10 M31.5 13.5 L35 10 L38.5 13.5" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    hip_abduction: `
      <circle cx="24" cy="14" r="4" fill="#E8EDF5"/>
      <polyline points="24,19 24,35 24,53" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="24" y1="35" x2="45" y2="48" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="26" cy="35" r="5" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="26" cy="35" r="2.8" fill="#FF9F0A"/>
      <path d="M38 35 Q45 36 49 42 M49.5 38 L49.4 42.6 L45.2 41.2" fill="none" stroke="#30D158" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    shoulder_press: `
      <circle cx="32" cy="24" r="4" fill="#E8EDF5"/>
      <line x1="32" y1="29" x2="32" y2="52" stroke="#E8EDF5" stroke-width="3.8" stroke-linecap="round"/>
      <polyline points="25,32 19,26 19,15" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="39,32 45,26 45,15" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="13" y1="15" x2="51" y2="15" stroke="#9BA3B0" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="11" y="11" width="3.5" height="8" rx="1.2" fill="#9BA3B0"/>
      <rect x="49.5" y="11" width="3.5" height="8" rx="1.2" fill="#9BA3B0"/>
      <circle cx="24" cy="31" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="40" cy="31" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="24" cy="31" r="2.2" fill="#FF9F0A"/>
      <circle cx="40" cy="31" r="2.2" fill="#FF9F0A"/>
      <path d="M32 12 L32 6 M29 8.8 L32 6 L35 8.8" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    lat_raise: `
      <circle cx="32" cy="15" r="4" fill="#E8EDF5"/>
      <line x1="32" y1="20" x2="32" y2="41" stroke="#E8EDF5" stroke-width="3.8" stroke-linecap="round"/>
      <polyline points="26,54 29,41 35,41 38,54" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="27" y1="25" x2="12" y2="27" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <line x1="37" y1="25" x2="52" y2="27" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round"/>
      <rect x="8.5" y="24" width="4" height="6" rx="1.4" fill="#9BA3B0"/>
      <rect x="51.5" y="24" width="4" height="6" rx="1.4" fill="#9BA3B0"/>
      <circle cx="26" cy="24" r="3.8" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="38" cy="24" r="3.8" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="26" cy="24" r="2.2" fill="#FF9F0A"/>
      <circle cx="38" cy="24" r="2.2" fill="#FF9F0A"/>
      <path d="M12 37 Q10 31 14 22" fill="none" stroke="#30D158" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M52 37 Q54 31 50 22" fill="none" stroke="#30D158" stroke-width="2.1" stroke-linecap="round"/>
    `,

    bicep_curl: `
      <circle cx="26" cy="14" r="4" fill="#E8EDF5"/>
      <line x1="26" y1="19" x2="26" y2="53" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <polyline points="26,23 28,36 42,27" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="44" cy="26" r="3.4" fill="#9BA3B0"/>
      <circle cx="31" cy="31" r="4.8" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="31" cy="31" r="2.7" fill="#FF9F0A"/>
      <path d="M46 40 Q51 34 48 25 M45.5 28 L47.8 24.4 L51 26.8" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    tricep_pushdown: `
      <line x1="48" y1="8" x2="48" y2="54" stroke="#6E7787" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="48" y1="12" x2="39" y2="39" stroke="#6E7787" stroke-width="2" stroke-dasharray="3 2"/>
      <circle cx="24" cy="14" r="4" fill="#E8EDF5"/>
      <line x1="24" y1="19" x2="24" y2="53" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <polyline points="24,23 27,34 39,40" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="24" cy="29" r="4.5" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="24" cy="29" r="2.6" fill="#FF9F0A"/>
      <path d="M39 27 L39 36 M36 33 L39 36.5 L42 33" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    core_crunch: `
      <line x1="10" y1="51" x2="54" y2="51" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="20" cy="28" r="4" fill="#E8EDF5"/>
      <path d="M23 32 Q28 45 38 45 L47 36 L52 49" fill="none" stroke="#E8EDF5" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="32" cy="42" r="5" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="32" cy="42" r="2.8" fill="#FF9F0A"/>
      <path d="M26 21 Q34 19 39 25 M35.5 25 L39.5 25.5 L38.5 21.5" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    wall_sit: `
      <line x1="16" y1="10" x2="16" y2="54" stroke="#6E7787" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="14" y1="54" x2="52" y2="54" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="23" cy="18" r="4" fill="#E8EDF5"/>
      <polyline points="22,23 22,38 38,38 38,53" fill="none" stroke="#E8EDF5" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="31" cy="38" r="5" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="31" cy="38" r="2.8" fill="#FF9F0A"/>
      <circle cx="46" cy="20" r="6" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="46,17 46,20 48.5,21.5" fill="none" stroke="#30D158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    plank: `
      <line x1="8" y1="48" x2="56" y2="48" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="15" cy="31" r="3.8" fill="#E8EDF5"/>
      <line x1="19" y1="33" x2="51" y2="44" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <polyline points="22,35 20,46 14,46" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="34" cy="38" r="5" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="34" cy="38" r="2.8" fill="#FF9F0A"/>
      <circle cx="46" cy="19" r="6" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="46,16 46,19 48.5,20.5" fill="none" stroke="#30D158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    side_plank: `
      <line x1="8" y1="49" x2="56" y2="49" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="18" cy="24" r="3.8" fill="#E8EDF5"/>
      <line x1="21" y1="28" x2="50" y2="47" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <polyline points="24,31 21,47 15,47" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="27" y1="31" x2="29" y2="17" stroke="#E8EDF5" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="34" cy="37" r="5" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="34" cy="37" r="2.8" fill="#FF9F0A"/>
      <circle cx="48" cy="18" r="6" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="48,15 48,18 50.5,19.5" fill="none" stroke="#30D158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    dead_hang: `
      <line x1="12" y1="11" x2="52" y2="11" stroke="#9BA3B0" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="32" cy="24" r="4" fill="#E8EDF5"/>
      <polyline points="22,11 24,23 32,29 40,23 42,11" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="32" y1="29" x2="32" y2="53" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <circle cx="23" cy="14" r="3.4" fill="#FF9F0A" fill-opacity="0.35"/>
      <circle cx="41" cy="14" r="3.4" fill="#FF9F0A" fill-opacity="0.35"/>
      <circle cx="23" cy="14" r="2" fill="#FF9F0A"/>
      <circle cx="41" cy="14" r="2" fill="#FF9F0A"/>
      <circle cx="49" cy="38" r="6" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="49,35 49,38 51.5,39.5" fill="none" stroke="#30D158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    pushup_hold: `
      <line x1="8" y1="49" x2="56" y2="49" stroke="#6E7787" stroke-width="2" stroke-linecap="round"/>
      <circle cx="15" cy="36" r="3.8" fill="#E8EDF5"/>
      <line x1="19" y1="38" x2="52" y2="46" stroke="#E8EDF5" stroke-width="3.6" stroke-linecap="round"/>
      <polyline points="23,39 27,42 23,48" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="23" cy="39" r="4.8" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="23" cy="39" r="2.7" fill="#FF9F0A"/>
      <circle cx="46" cy="20" r="6" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="46,17 46,20 48.5,21.5" fill="none" stroke="#30D158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    farmer_hold: `
      <circle cx="32" cy="13" r="4" fill="#E8EDF5"/>
      <line x1="32" y1="18" x2="32" y2="39" stroke="#E8EDF5" stroke-width="3.8" stroke-linecap="round"/>
      <polyline points="27,54 30,39 34,39 37,54" fill="none" stroke="#E8EDF5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="27" y1="21" x2="21" y2="39" stroke="#E8EDF5" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="37" y1="21" x2="43" y2="39" stroke="#E8EDF5" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="16" y="38" width="9" height="4.5" rx="1.6" fill="#9BA3B0"/>
      <rect x="39" y="38" width="9" height="4.5" rx="1.6" fill="#9BA3B0"/>
      <circle cx="20.5" cy="36" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="43.5" cy="36" r="3.6" fill="#FF9F0A" fill-opacity="0.32"/>
      <circle cx="20.5" cy="36" r="2.1" fill="#FF9F0A"/>
      <circle cx="43.5" cy="36" r="2.1" fill="#FF9F0A"/>
      <circle cx="51" cy="18" r="5.5" fill="none" stroke="#30D158" stroke-width="2"/>
      <polyline points="51,15.5 51,18 53,19.2" fill="none" stroke="#30D158" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    `,

    cardio: `
      <line x1="10" y1="53" x2="54" y2="45" stroke="#6E7787" stroke-width="3.2" stroke-linecap="round"/>
      <line x1="48" y1="46" x2="51" y2="23" stroke="#6E7787" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="44" y1="23" x2="53" y2="23" stroke="#9BA3B0" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="32" cy="16" r="4" fill="#E8EDF5"/>
      <polyline points="30,21 26,33 36,39 39,46" fill="none" stroke="#E8EDF5" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="26,33 20,42 15,49" fill="none" stroke="#E8EDF5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="29,24 38,28 41,25" fill="none" stroke="#E8EDF5" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="29" cy="27" r="4.2" fill="#FF9F0A" fill-opacity="0.3"/>
      <circle cx="29" cy="27" r="2.4" fill="#FF9F0A"/>
      <path d="M12 20 L22 20 M19 17 L22 20 L19 23" fill="none" stroke="#30D158" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    `
  };

  function resolveFallbackIcon(ex) {
    if (!ex) return 'bench_press';
    if (ex.icon && SVG_DEFS[ex.icon]) return ex.icon;
    const m = ex.muscle || '';
    if (m === '胸') return ex.type === 'isolation' ? 'chest_fly' : 'bench_press';
    if (m === '背') return 'row';
    if (m === '腿') return ex.mode === 'timed' ? 'wall_sit' : 'squat';
    if (m === '臀') return 'hip_thrust';
    if (m === '肩') return ex.type === 'isolation' ? 'lat_raise' : 'shoulder_press';
    if (m === '手臂') return 'bicep_curl';
    if (m === '核心') return ex.mode === 'timed' ? 'plank' : 'core_crunch';
    if (m === '有氧') return 'cardio';
    return 'bench_press';
  }

  function getExerciseIconSvg(iconKeyOrEx, size = 44) {
    const key = typeof iconKeyOrEx === 'string'
      ? (SVG_DEFS[iconKeyOrEx] ? iconKeyOrEx : 'bench_press')
      : resolveFallbackIcon(iconKeyOrEx);
    const inner = SVG_DEFS[key] || SVG_DEFS.bench_press;
    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" class="ex-svg-graphic" aria-hidden="true" focusable="false">${inner}</svg>`;
  }

  window.GYMLOG_ICONS = SVG_DEFS;
  window.getExerciseIconSvg = getExerciseIconSvg;
})();
