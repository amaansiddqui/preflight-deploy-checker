// A folded plane and flight path drawn entirely in local SVG.
export function Flight() {
  return <svg className="flight" viewBox="0 0 560 480" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="wing" x1="0" y1="0.5" x2="1" y2="0.6">
        <stop stopColor="#b7a1ff"/><stop offset=".5" stopColor="#8354ff"/><stop offset="1" stopColor="#dacaff"/>
      </linearGradient>
      <linearGradient id="body" x1="0" y1="1" x2=".85" y2="0">
        <stop stopColor="#5024eb"/><stop offset=".4" stopColor="#7e42fc"/><stop offset="1" stopColor="#bb9aff"/>
      </linearGradient>
      <linearGradient id="fold" x1="0" y1="1" x2="1" y2=".4">
        <stop stopColor="#4e2ac9"/><stop offset=".5" stopColor="#271377"/><stop offset="1" stopColor="#5838dd"/>
      </linearGradient>
      <radialGradient id="halo"><stop stopColor="#6f39ff" stopOpacity=".33"/><stop offset="1" stopColor="#5326da" stopOpacity="0"/></radialGradient>
      <linearGradient id="trail"><stop stopColor="#815eff" stopOpacity="0"/><stop offset=".6" stopColor="#936dff"/><stop offset="1" stopColor="#d9bfff"/></linearGradient>
      <filter id="blur" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="5"/></filter>
      <path id="spark" d="M0 -10Q1 0 10 0Q1 1 0 10Q-1 1 -10 0Q-1 -1 0 -10Z" fill="#d6c8ff"/>
    </defs>
    <ellipse cx="307" cy="215" rx="300" ry="250" fill="url(#halo)"/>
    <g stroke="#9982ff" strokeOpacity=".16" transform="rotate(-29 304 229)">
      <ellipse cx="304" cy="229" rx="269" ry="153" strokeDasharray="3 7"/>
      <ellipse cx="304" cy="229" rx="218" ry="124"/>
      <path d="M0 229H590M304 22V440" strokeDasharray="2 7"/>
    </g>
    <path d="M-12 419C145 455 205 293 115 311C52 324 88 434 244 288" stroke="url(#trail)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 9"/>
    <g strokeLinejoin="round" strokeWidth="1.2">
      <path d="M138 183 463 75 254 240Z" fill="url(#wing)" stroke="#cbb8ff"/>
      <path d="M254 240 463 75 290 253 247 332Z" fill="url(#fold)" stroke="#7d54ff"/>
      <path d="M247 332 290 253 328 288Z" fill="#4520b9" stroke="#815aff"/>
      <path d="M290 253 463 75 382 360Z" fill="url(#body)" stroke="#bfacff"/>
      <path d="M138 183 463 75 290 253" stroke="#ebdfff"/>
      <path d="M254 240 463 75 382 360" stroke="#b3a0ff"/>
      <path d="M290 253 382 360" stroke="#9468ff"/>
    </g>
    <g stroke="#9c76ff" strokeLinecap="round">
      <path d="m175 263 39-29m-30 56 48-39m-23 40 21-18" opacity=".55"/>
      <path d="m275 352 22-18m-45 45 12-10" opacity=".4"/>
    </g>
    {[[104,222],[400,404],[491,181],[219,86],[505,313],[63,367],[324,39],[147,388],[58,136],[484,72],[241,419]].map(([x,y],i) =>
      <g key={i} transform={`translate(${x} ${y})`}>
        <circle r={i % 3 === 0 ? 6 : 3} fill="#986cff" filter="url(#blur)"/>
        {i % 3 === 0 ? <use href="#spark"/> : <circle r="2" fill="#bda1ff"/>}
      </g>)}
  </svg>;
}
