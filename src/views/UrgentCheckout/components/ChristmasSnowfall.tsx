import { SnowflakeIcon } from '@phosphor-icons/react';

const SNOWFLAKES = [
  { left: '4%', top: '2%', size: 18, opacity: 0.22 },
  { left: '33%', top: '6%', size: 12, opacity: 0.16 },
  { left: '61%', top: '3%', size: 14, opacity: 0.18 },
  { left: '94%', top: '8%', size: 16, opacity: 0.2 },
  { left: '8%', top: '21%', size: 13, opacity: 0.14 },
  { left: '47%', top: '17%', size: 20, opacity: 0.12 },
  { left: '88%', top: '24%', size: 12, opacity: 0.18 },
  { left: '2%', top: '38%', size: 15, opacity: 0.16 },
  { left: '39%', top: '43%', size: 11, opacity: 0.12 },
  { left: '96%', top: '41%', size: 18, opacity: 0.14 },
  { left: '12%', top: '57%', size: 12, opacity: 0.18 },
  { left: '52%', top: '62%', size: 16, opacity: 0.12 },
  { left: '91%', top: '59%', size: 13, opacity: 0.16 },
  { left: '5%', top: '76%', size: 17, opacity: 0.14 },
  { left: '44%', top: '81%', size: 12, opacity: 0.12 },
  { left: '85%', top: '78%', size: 15, opacity: 0.18 },
  { left: '26%', top: '93%', size: 14, opacity: 0.14 },
  { left: '73%', top: '95%', size: 12, opacity: 0.12 },
];

export const ChristmasSnowfall = (): JSX.Element => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
    {SNOWFLAKES.map(({ left, top, size, opacity }) => (
      <SnowflakeIcon
        key={`${left}-${top}`}
        size={size}
        weight="thin"
        className="absolute text-white"
        style={{ left, top, opacity }}
      />
    ))}
  </div>
);
