package gameplay

import (
	"context"
	"time"
)

type Runtime struct{}

func New(now func() time.Time) *Runtime { return &Runtime{} }
func NewWithClock(clock IClock) *Runtime { return &Runtime{} }
func (r *Runtime) Register(reg Registration) error { return nil }
func (r *Runtime) RegisterTarget(reg TargetRegistration) error { return nil }
func (r *Runtime) RegisterSource(reg SourceRegistration) error { return nil }
func (r *Runtime) RegisterDomain(reg DomainRegistration) error { return nil }
func (r *Runtime) RegisterClubPolicy(reg ClubPolicyRegistration) error { return nil }
func (r *Runtime) SetWorld(world IWorld) error { return nil }
func (r *Runtime) Require(req Requirements) error { return nil }
func (r *Runtime) Seal() error { return nil }
func (r *Runtime) Registrations() []Registration { return []Registration{} }
func (r *Runtime) Run(ctx context.Context) error { return nil }
func (r *Runtime) Close() error { return nil }
func (r *Runtime) ReserveConnection() (ConnectionID, error) { return 0, nil }
func (r *Runtime) Disconnect(connection ConnectionID) {}
func (r *Runtime) Open(connection ConnectionID, request OpenRequest) (OpenReply, error) { return OpenReply{}, nil }
func (r *Runtime) Submit(connection ConnectionID, envelope IntentEnvelope) (Commit, error) { return Commit{}, nil }
func (r *Runtime) Delivery(connection ConnectionID) (Delivery, error) { return Delivery{}, nil }
func (r *Runtime) Ack(connection ConnectionID, generation Generation, sequence Sequence) error { return nil }
func (r *Runtime) Changes() <-chan ConnectionID {
	ch := make(chan ConnectionID)
	close(ch)
	return ch
}
func ApplyCore(tx *Transaction, intent Intent) Decision { return Decision{} }
