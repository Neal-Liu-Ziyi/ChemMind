// Qualitative palettes: https://vega.github.io/vega/docs/schemes/
// and https://colorbrewer2.org/ (8-class Set2 / Dark2).
export const networkPalettes={
  tableau:{en:'Tableau · balanced',zh:'Tableau · 雅致',colors:['#4E79A7','#F28E2B','#E15759','#76B7B2','#59A14F','#EDC948','#B07AA1','#FF9DA7','#9C755F','#BAB0AC']},
  set2:{en:'ColorBrewer · soft',zh:'ColorBrewer · 柔和',colors:['#66C2A5','#FC8D62','#8DA0CB','#E78AC3','#A6D854','#FFD92F','#E5C494','#B3B3B3']},
  dark2:{en:'ColorBrewer · contrast',zh:'ColorBrewer · 鲜明',colors:['#1B9E77','#D95F02','#7570B3','#E7298A','#66A61E','#E6AB02','#A6761D','#666666']},
};
export type NetworkPalette=keyof typeof networkPalettes;
export function paletteColor(palette:NetworkPalette,community:number) {
  const colors=networkPalettes[palette].colors;
  // Extra communities keep a distinct deterministic colour instead of cycling.
  return colors[community-1]||`hsl(${Math.round((community*137.508)%360)} 45% 48%)`;
}
