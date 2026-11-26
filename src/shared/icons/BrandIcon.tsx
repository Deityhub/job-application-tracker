import * as React from "react";

const BrandIcon: React.FC<{ size?: number, [key: string]: unknown }> = (props) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={props.size || 300}
    height={props.size || 300}
    viewBox="0 0 300 300"
    fill="none"
    {...props}
  >
    <defs>
      <linearGradient
        id="bg-grad"
        x1={24}
        y1={24}
        x2={276}
        y2={276}
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#232b32" />
        <stop offset="100%" stopColor="#232b32" />
      </linearGradient>
    </defs>
    <rect x={20} y={20} width={260} height={260} rx={64} fill="url(#bg-grad)" />
    <rect
      x={21}
      y={21}
      width={258}
      height={258}
      rx={63}
      stroke="#FFFFFF"
      strokeOpacity={0.16}
      strokeWidth={2}
    />
    <g
      transform="translate(66, 66) scale(7)"
      stroke="#FFFFFF"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6" />
      <path d="M11 20H6.5A3.5 3.5 0 0 1 3 16.5v-7A3.5 3.5 0 0 1 6.5 6h11A3.5 3.5 0 0 1 21 9.5V11" />
      <circle cx={17} cy={17} r={4.5} />
      <path d="M17 15v2.2l1.5 1" />
    </g>
  </svg>
);


export default BrandIcon;
