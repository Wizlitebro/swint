import { useEffect, useRef, useState } from 'react';

export default function OnboardingIdentityCapture({ photo, onChange }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [starting, setStarting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser cannot access a camera. Open Swint in a browser with camera support to continue.');
      return;
    }
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      if (!videoRef.current) {
        stopCamera();
        setCameraError('The camera preview could not be opened. Try again.');
        return;
      }
      videoRef.current.srcObject = stream;
      setCameraActive(true);
      await videoRef.current.play();
    } catch (error) {
      stopCamera();
      setCameraError(error?.name === 'NotAllowedError'
        ? 'Camera permission is required. Allow camera access in your browser settings, then try again.'
        : 'Could not start the camera. Check that it is connected and not being used by another app.');
    } finally {
      setStarting(false);
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('Wait for the camera preview, then take the photo.');
      return;
    }
    const side = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 640;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Could not capture the photo. Try again.');
      return;
    }
    context.drawImage(
      video,
      (video.videoWidth - side) / 2,
      (video.videoHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const capturedPhoto = canvas.toDataURL('image/jpeg', 0.8);
    if (capturedPhoto.length > 2_000_000) {
      setCameraError('The captured photo is too large. Retake it in better lighting.');
      return;
    }
    onChange(capturedPhoto);
    stopCamera();
  };

  return (
    <div className="onboarding-identity-capture">
      <p className="note">Take a live camera photo for the administrator reviewing your account. File uploads are not accepted. The private photo is deleted immediately if your request is declined, or after 48 hours if approved.</p>
      {photo ? (
        <div className="onboarding-identity-result">
          <img src={photo} alt="Your captured identity photo" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { onChange(''); setCameraError(''); }}>Retake photo</button>
        </div>
      ) : (
        <>
          <div className="onboarding-identity-camera" hidden={!cameraActive}>
              <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" />
              <button className="btn btn-primary btn-sm" type="button" onClick={capture}>Take photo</button>
          </div>
          {!cameraActive && <button className="btn btn-ghost btn-sm" type="button" disabled={starting} onClick={startCamera}>{starting ? 'Opening camera...' : 'Open camera'}</button>}
        </>
      )}
      {cameraError && <p className="error" role="alert">{cameraError}</p>}
    </div>
  );
}
