import { useEffect } from "react";
import { restoreSectionNavigation } from "./sectionNavigation";
import { currentUser } from "./booking/api";
import Navbar from "./components/Navbar";
import "./App.css";
import reference_1 from "./assets/reference-1.webp";
import reference_2 from "./assets/reference-2.webp";
import reference_3 from "./assets/reference-3.jpeg";
import reference_4 from "./assets/reference-4.jpeg";

export default function App() {
  useEffect(()=>{if(currentUser()){window.location.replace('/profile');return;}restoreSectionNavigation();}, []);
  if(currentUser())return null;
  return <>
    <Navbar />
<main id="top"><section className="hero"><div className="hero-content"><div className="eyebrow">Strength · Mobility · Balance</div><h1>Move with<br />purpose.</h1><h2>Personal Trainer -<br />NASM Corrective Exercise Specialist</h2><em>The Art of Fitness</em><br /><a className="btn" href="/booking">Start Your Journey</a></div></section><section className="values"><div className="value"><b>STRENGTH</b><span>Train with intention</span></div><div className="value"><b>MOBILITY</b><span>Move with freedom</span></div><div className="value"><b>BALANCE</b><span>Feel stronger every day</span></div></section><section className="about" id="about"><div aria-label="Anna Rafailidou training with a dumbbell in the gym" className="portrait" role="img" style={{"backgroundImage": `url(${reference_3})`, "backgroundPosition": "center 42%", "backgroundSize": "cover"}}></div><div className="about-copy"><div className="eyebrow">Meet Anna</div><h2>Movement is<br />a way of life.</h2><div className="line"></div><p className="subtitle">Anna Rafailidou · Personal Trainer & Sport Scientist</p><p>I believe training should be as individual as you are.</p><p>Combining Sports Science, Corrective Exercise NASM, Pilates and Fitness, I create personalized training programs that help you move better, feel stronger and build confidence in your body.</p><p>Whether in person or online, every session is designed around you.</p></div></section><section className="services" id="services"><div className="eyebrow">What I Offer</div><h2>Training designed for you.</h2><p className="intro-line">A thoughtful combination of science, movement and individual attention.</p><div className="cards">
<article className="card"><span className="num">01 — PERSONAL TRAINING</span><hr /><h3>Personal Training for all fitness levels – from beginners to athletes.</h3>
<p>With a strong focus on movement quality, individual abilities and personal goals, I combine Strength &amp; Weight Training, Functional Training, Pilates and Corrective Exercise to create highly personalised training programmes.</p>
<p>Whether your goal is to build muscle, increase strength, improve body composition or enhance athletic performance, my approach is designed to achieve optimal and sustainable results.</p>
<p>Every body is unique – and so should be its training.</p></article>
<article className="card"><span className="num">02 — STRENGTH & FITNESS</span><hr /><h3>Build Strength. Transform Your Body. Elevate Your Performance.</h3>
<p>A combination of progressive strength training, resistance exercises, cardiovascular and functional training designed to build muscle mass, improve body composition, increase endurance and enhance physical performance.</p>
<p>Training intensity and methodology are adapted to your individual fitness level, abilities and goals, ensuring effective and sustainable progress.</p>
<p>Become stronger, fitter and more confident.</p></article>
<article className="card corrective-card">
  <span className="num">03 — CORRECTIVE EXERCISE</span>
  <p className="certification">Certified Corrective Exercise Specialist (NASM)</p>
  <p className="certification-issuer">National Academy of Sports Medicine</p>
  <hr />
  <h4>Move Better. Feel Stronger.</h4>
  <p>The human body functions as an interconnected kinetic chain. A muscular imbalance in one area can affect movement throughout the body.</p>
  <p>Through individual movement assessments and targeted exercises, Corrective Exercise aims to identify and address muscular imbalances before they develop into pain or injuries requiring physiotherapy. It also supports post-rehabilitation training, helping to reduce the risk of recurring problems.</p>
  <p>Whether you spend long hours working at a desk or in front of a computer, lead an active lifestyle or are an athlete, Corrective Exercise helps improve mobility, stability, posture and movement efficiency.</p>
</article>
<article className="card"><span className="num">04 — PILATES MAT</span><hr /><h3>Balance in Motion.</h3>
<p>A precise and controlled training method focusing on deep core strength, postural alignment, flexibility, stability and body awareness.</p>
<p>Through concentration and precise movement, Pilates enhances muscular balance, coordination and overall movement quality.</p>
<p>Suitable for all levels, from beginners to advanced Pilates practitioners, with exercises adapted to individual abilities and goals.</p>
<p>Move with precision. Feel the difference.</p></article>
<article className="card"><span className="num">05 — MOVEMENT ASSESSMENT · IN PERSON</span><hr /><h3>Understand Your Body. Unlock Its Potential.</h3>
<p>A comprehensive individual assessment based on the NASM Corrective Exercise methodology.</p>
<p>Through a series of static and dynamic movement assessments, mobility, stability and strength tests, as well as movement analysis under load, I identify potential muscular imbalances, movement restrictions and compensatory patterns.</p>
<p>Based on these findings, I develop targeted exercise strategies to address overactive and underactive muscles, restore muscular balance and optimise movement efficiency and physical performance.</p>
<p>Better movement begins with understanding your body.</p></article>
<article className="card"><span className="num">06 — SEMI-PERSONAL TRAINING</span><hr /><h3>Join a Group or Create Your Own.</h3>
<p>Live small-group training sessions for two to six participants, combining the benefits of personal training with the motivation and energy of a group.</p>
<p>The limited number of participants allows me to closely observe your movements, offer corrections and provide individual guidance.</p>
<p>You can join an existing group or create your own private training group with friends or family and train together online, each from the comfort of your own home, regardless of where you live.</p>
<p>Pricing is adjusted according to the number of participants, making personalized training more accessible and affordable.</p>
<p>Greek-speaking online groups are also available.</p></article>
</div></section><section className="approach" id="approach"><div><div className="eyebrow">My Approach</div><h2>Every Body Is Different.<br />Every Program Should Be Too.</h2></div><div><p>Every body is different. I combine Fitness, Pilates, Corrective Exercise NASM, Strength and Mobility according to your movement, abilities and goals. Your training can change as you progress.</p><p>Using movement assessments and individualized training, I focus on improving movement quality, strength, mobility and balance. Your program evolves with your progress.</p><p>Above all, I believe exercise should be a pleasure, not an obligation. My goal is to help you feel confident, enjoy your training and make movement a natural part of your life.</p><div className="quote">Understand Your Body. Find Your Balance. Enjoy Your Training.</div></div></section><section className="mini-gallery"><div className="eyebrow">Movement in everyday life</div><h2>Find your freedom to move.</h2><img alt="Outdoor movement and fitness on a running track" className="gallery-photo" src={reference_4} /></section><section className="price-section" id="pricing"><div className="price-wrap">
<div className="eyebrow">Training & Pricing</div><h2>Choose what works for you.</h2>
<p className="price-intro">Individual coaching, small-group sessions or training at your preferred location. Every program is designed with personal attention.</p>
<div className="price-grid">
<article className="price-card"><div className="price-label">01 · One-to-one · Live Online</div><h3>Online Personal Training</h3><div className="price-desc">Train from anywhere with real-time guidance and movement corrections.</div>
<div className="price-subhead">Individual Personal Training</div>
<table className="price-table"><tbody><tr><td>5 Sessions</td><td>CHF 450</td></tr><tr><td>10 Sessions</td><td>CHF 850</td></tr><tr><td>20 Sessions</td><td>CHF 1’600</td></tr></tbody></table>
<div className="price-subhead">Combination Offer · For Existing Group Members</div><table className="price-table"><tbody><tr><td>10 Individual Personal Training Sessions</td><td><s>CHF 850</s>   CHF 750</td></tr></tbody></table>
<p className="price-note">Exclusive offer for clients already attending Semi-Personal Group Training: save CHF 100 when purchasing a package of 10 individual online Personal Training sessions. Group sessions are booked separately.</p>
<a className="price-chip" href="/booking?type=online">Book Online Personal Training</a></article>
<article className="price-card"><div className="price-label">02 · Individual or Duo · In Person</div><h3>In-Person Training</h3><div className="price-desc">Personalized training at your home or outdoors, alone or together with a partner or friend. 60-minute sessions.</div>
<div className="price-subhead">Individual Personal Training</div><table className="price-table"><tbody><tr><td>Single Session</td><td>CHF 150</td></tr><tr><td>10 Sessions</td><td>CHF 1’400</td></tr><tr><td>20 Sessions</td><td>CHF 2’700</td></tr></tbody></table>
<div className="price-subhead">Duo Personal Training · 2 people</div><table className="price-table"><tbody><tr><td>Single Session</td><td>CHF 200</td></tr><tr><td>10 Sessions</td><td>CHF 1’800</td></tr><tr><td>20 Sessions</td><td>CHF 3’400</td></tr></tbody></table>
<p className="price-note">Duo prices are for both participants together. Starting rates for Thalwil and nearby areas; additional travel fees may apply based on location.</p>
<div className="price-rule"></div><div className="price-subhead">Private Gym or Studio</div><p className="price-desc" style={{"margin": "0"}}>At an agreed training location. Pricing upon request, depending on location and studio fees.</p>
<a className="price-chip" href="/booking?type=in-person">Request In-Person Training</a></article>
</div>
<article className="price-card group-program">
  <div className="price-label">03 · Semi-Personal · Up to 6 people</div>
  <h3>Online Small-Group Training</h3>
  <p className="price-desc">Train together with personal attention. Live, Greek-speaking classes with a maximum of six participants, so I can observe your movements, offer corrections and guide each person.</p>
  <div className="group-grid">
    <div>
      <div className="price-subhead">Group packages · Per person</div>
      <table className="price-table"><tbody>
        <tr><td>10 Classes · Valid 3 months</td><td>CHF 300</td></tr>
        <tr><td>20 Classes · Valid 6 months</td><td>CHF 560</td></tr>
      </tbody></table>
      <a className="price-chip" href="/booking?tab=group">Choose a Group Class</a>
    </div>
    <div>
      <div className="price-subhead">Weekly schedule · Language: Greek</div>
      <p>Monday <b>12:00 &amp; 18:00</b><br />Wednesday <b>12:00</b><br />Friday <b>12:00 &amp; 17:00</b></p>
      <small>Times shown in Switzerland local time.</small>
    </div>
  </div>
  <div className="price-rule"></div>
  <div className="price-subhead">Prefer your own group?</div>
  <p className="price-desc">Train with friends in a private small group, adapted to your goals and abilities. Sessions are arranged individually.</p>
  <a className="price-chip" href="https://www.instagram.com/anna_rafailidou/" rel="noopener noreferrer" target="_blank">Request a Private Group</a>
</article>
<p className="price-note" style={{"marginTop": "20px"}}>Indicative prices for review. Sessions and package terms are confirmed individually.</p>
<div className="group-booking" style={{"marginTop": "24px"}}><div className="eyebrow">BOOKING POLICY</div><h3>24-Hour Cancellation Policy</h3><p>All individual, duo and semi-personal sessions — online or in person — may be cancelled or rescheduled at least 24 hours in advance. Later cancellations and missed sessions are charged in full or deducted from your package.</p></div>
</div></section><section className="closing" id="contact" aria-labelledby="contact-heading">
  <div className="contact-copy">
    <div className="eyebrow">Get in touch</div>
    <h2 id="contact-heading">Have a question? Let’s talk.</h2>
    <p>Not sure which training is right for you? Get in touch with Anna to talk about your goals and find your next step.</p>
  </div>
  <div className="contact-actions">
    <a className="btn" href="https://wa.me/41798636382" target="_blank" rel="noopener noreferrer">WhatsApp</a>
    <a className="btn" href="mailto:a.rafailidou@yahoo.com">Email Anna</a>
    <a className="btn" href="https://www.instagram.com/anna_rafailidou/" target="_blank" rel="noopener noreferrer">Instagram</a>
  </div>
</section></main><footer><strong>ANNA RAFAILIDOU</strong><span>Zurich · Online training</span><span>© 2026 Anna Rafailidou · <a href="https://www.instagram.com/anna_rafailidou/" rel="noopener" target="_blank">Instagram</a></span></footer>
  </>;
}
