import {ChevronDown,ChevronRight,Maximize,Palette,Pencil,Plus,Type,Unlock,ZoomIn,ZoomOut,Mic,Upload,LogOut,EllipsisVertical,Menu,PanelLeftOpen,PanelRightOpen,ChevronFirst,ChevronLast,Trash2,Undo2,Redo2,Magnet,Scissors,MoveHorizontal,ArrowLeftRight,ArrowRightLeft,ListOrdered,AlignHorizontalJustifyStart,Image,Film} from "lucide-react"
import type { Command } from "../project/types";

const dimensions = {
  imgAddOnLeft: [18.542, 15.8438],
  imgAddOnRight: [18.542, 15.8438],
  imgDeleteLeft: [13.1436, 15.8438],
  imgDeleteRight: [13.1436, 15.8438],
  imgEnableSnapping: [10.9632, 22],
  imgFiRrAngleSmallDown: [14, 14],
  imgFiRrAngleSmallRight: [24, 24],
  imgFiRrExpand: [24, 24],
  imgFiRrPalette: [24, 24],
  imgFiRrPencil: [24, 24],
  imgFiRrPlus: [9, 9],
  imgFiRrText: [18, 18],
  imgFiRrText1: [24, 24],
  imgFiRrTrash: [19, 19],
  imgFiRrUnlock: [11, 11],
  imgFiRrUnlock1: [5, 5],
  imgFiRrZoomIn: [24, 24],
  imgFiRrZoomOut: [24, 24],
  imgFiRsMicrophone: [24, 24.0003],
  imgFiRsUpload: [11, 11],
  imgFrame105: [14, 22],
  imgFrame30: [153.657, 54],
  imgGroup: [17.7143, 17.7008],
  imgGroup1: [14, 12],
  imgGroup2: [14, 12],
  imgLine1: [1142, 1],
  imgRearrange: [30.8092, 14],
  imgSlipTool: [36, 15],
  imgSplit: [13.1436, 15.8438],
  imgSwapWithLeft: [17, 30],
  imgSwapWithRight: [17, 30],
  imgUnion: [23.0303, 17.2207],
  imgUnion1: [15.4326, 17.6963],
  imgUnion2: [25.9999, 26.4999],
  imgUnion3: [25.9999, 26.4999],
  imgUnion4: [1, 5],
  imgUnion5: [2, 10],
  imgUnion6: [13, 29.5],
  imgUnion7: [24.249, 453.5],
  imgVector1: [1, 19.5],
  imgVector52: [4.70711, 3.06066],
  imgImage3: [15.43, 15.43],
} as const;
export type DesignIconName = keyof typeof dimensions;

export const editTools = {
  delete: ["imgFiRrTrash", "Delete"],
  undo: ["imgGroup1", "Undo"],
  redo: ["imgGroup2", "Redo"],
  split: ["imgSplit", "Split"],
  "trim-left": ["imgDeleteLeft", "Delete Left"],
  "trim-right": ["imgDeleteRight", "Delete Right"],
  "add-left": ["imgAddOnLeft", "Add Empty Cell to Left"],
  "add-right": ["imgAddOnRight", "Add Empty Cell to Right"],
  "swap-left": ["imgSwapWithLeft", "Swap with Left"],
  "swap-right": ["imgSwapWithRight", "Swap with Right"],
  snap: ["imgEnableSnapping", "Enable or disable snapping"],
  magnet: ["imgFrame105", "Snap All"],
  rearrange: ["imgRearrange", "Rearrange"],
  slip: ["imgSlipTool", "Slip Tool"],
} as const satisfies Record<Command, readonly [DesignIconName, string]>;

/** Decorative artwork exported from the Scene Flow frame. The button supplies its accessible name. */
export function DesignIcon({
  name,
  size,
  className,
}: {
  name: DesignIconName;
  size?: number;
  className?: string;
}) {
  const Icon=({imgFiRrAngleSmallDown:ChevronDown,imgFiRrAngleSmallRight:ChevronRight,imgFiRrExpand:Maximize,imgFiRrPalette:Palette,imgFiRrPencil:Pencil,imgFiRrPlus:Plus,imgFiRrText:Type,imgFiRrText1:Type,imgFiRrUnlock:Unlock,imgFiRrUnlock1:Unlock,imgFiRrZoomIn:ZoomIn,imgFiRrZoomOut:ZoomOut,imgFiRsMicrophone:Mic,imgFiRsUpload:Upload,imgUnion1:LogOut,imgUnion2:ZoomOut,imgUnion3:ZoomIn,imgUnion5:EllipsisVertical,imgAddOnLeft:PanelLeftOpen,imgAddOnRight:PanelRightOpen,imgDeleteLeft:ChevronFirst,imgDeleteRight:ChevronLast,imgFiRrTrash:Trash2,imgGroup1:Undo2,imgGroup2:Redo2,imgEnableSnapping:Magnet,imgSplit:Scissors,imgSlipTool:MoveHorizontal,imgSwapWithLeft:ArrowLeftRight,imgSwapWithRight:ArrowRightLeft,imgRearrange:ListOrdered,imgUnion:Menu,imgFrame105:AlignHorizontalJustifyStart,imgImage3:Image} as Record<string,typeof Menu>)[name]||Film
  return <Icon size={size||17} className={className} aria-hidden="true" />
}
