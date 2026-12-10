const LIGHT_BULB_CLASSNAMES = [
  'bg-crimson-20 shadow-crimson-20',
  'bg-gold-10 shadow-gold-10',
  'bg-emerald-10 shadow-emerald-10',
  'bg-azure-20 shadow-azure-20',
  'bg-amber shadow-amber',
  'bg-violet shadow-violet',
];

const LIGHT_BULB_COUNT = 24;

const getBulbCableHeight = (index: number) => (index % 4 === 0 ? 10 : 18);

export const ChristmasLights = (): JSX.Element => (
  <div
    aria-hidden="true"
    className="pointer-events-none flex w-full flex-row items-start justify-between border-t-2 border-navy-10 px-2"
  >
    {Array.from({ length: LIGHT_BULB_COUNT }, (_, index) => (
      <div key={index} className={`flex-col items-center ${index % 2 ? 'hidden sm:flex' : 'flex'}`}>
        <div className="w-px bg-navy-10" style={{ height: getBulbCableHeight(index) }} />
        <div
          className={`h-3 w-3 rounded-full shadow-[0_0_12px_2px] ${
            LIGHT_BULB_CLASSNAMES[index % LIGHT_BULB_CLASSNAMES.length]
          }`}
        />
      </div>
    ))}
  </div>
);
