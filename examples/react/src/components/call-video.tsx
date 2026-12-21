import { FC, useEffect, useRef, useState } from 'react';

import 'styles/components/call-video.css';

interface CallVideoProps {
  remote: MediaStream | null;
  local: MediaStream | null;
  /** Counterclockwise quarter turns that put the peer upright (0..3). */
  orientation: number;
}

/**
 * The peer's video, turned upright, and our own camera in the corner.
 *
 * The frame arrives in the orientation of the peer's sensor, and the phone says separately
 * how many quarter turns to undo. On an odd turn width and height swap places, or the picture
 * would spill out of the frame.
 */
const CallVideo: FC<CallVideoProps> = ({ remote, local, orientation }) => {
  const wrap = useRef<HTMLDivElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const localRef = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const hasSelf = Boolean(local?.getVideoTracks().length);

  useEffect(() => {
    if (remoteRef.current) remoteRef.current.srcObject = remote;
  }, [remote]);

  useEffect(() => {
    if (localRef.current) localRef.current.srcObject = local;
  }, [local, hasSelf]);

  useEffect(() => {
    const node = wrap.current;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: node.clientWidth, height: node.clientHeight })
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const odd = orientation % 2 === 1;
  const style = {
    width: odd ? size.height : '100%',
    height: odd ? size.width : '100%',
    transform: `translate(-50%, -50%) rotate(${-orientation * 90}deg)`,
  };

  return (
    <div className="call-video" ref={wrap}>
      <video className="call-video__remote" ref={remoteRef} style={style} autoPlay playsInline />
      {hasSelf && <video className="call-video__self" ref={localRef} autoPlay playsInline muted />}
    </div>
  );
};

export default CallVideo;
