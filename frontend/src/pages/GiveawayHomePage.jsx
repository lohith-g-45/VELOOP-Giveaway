import GiveawayHero from '../components/GiveawayHero.jsx'
import { GiveawayListings, GiveawayStats, HowToParticipate, TrustAndFaq, WinnersSection } from '../components/GiveawaySections.jsx'

function GiveawayHomePage() {
  return <>
    <GiveawayHero />
    <GiveawayStats />
    <GiveawayListings />
    <HowToParticipate />
    <WinnersSection />
    <TrustAndFaq />
  </>
}

export default GiveawayHomePage
